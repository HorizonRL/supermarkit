import {
  arrayRemove, arrayUnion, collection, deleteField, doc, type DocumentData, type DocumentReference,
  type DocumentSnapshot, FieldPath, type Firestore, getDoc, getDocs, increment, limit, onSnapshot, orderBy, query,
  type Query, runTransaction, setDoc, updateDoc, waitForPendingWrites, where, writeBatch, deleteDoc,
} from 'firebase/firestore'
import { frequentKey, itemData, itemFrom, listFrom, num, str, strings, strOrNull } from '../domain/stored'
import { findDuplicate, mergeItems } from '../domain/suggestions'
import { type FinishMode, finishPlan, progress, receiptItems, stopwatchAfter, type TripItem } from '../domain/session'
import {
  type AppUser, DEFAULT_ORDER, type FrequentItem, type GroceryItem, type InboxEntry, type ItemState,
  normalizeEmail, type SessionState, type ShoppingList, type ShoppingSession, type Store, toCategory,
  toUnit, type TripPart,
} from '../model'

export type Unsubscribe = () => void

export interface AddResult {
  names: string[]
  /** Names that were already on the list (their amount was updated instead). */
  merged: string[]
}

/** An assistant (Claude, Muse...) the user let into their lists. */
export interface Connection {
  id: string
  app: string
  createdAt: number
}

/** Thrown when some of the lists picked for a new trip are already being shopped. */
export class TripConflictError extends Error {
  constructor(readonly listIds: string[]) {
    super('Some lists already have a trip in progress')
  }
}

/**
 * Firestore writes apply locally at once and sync when online. Waiting for the server would freeze the UI
 * offline, so wait briefly and otherwise let the write sync in the background.
 */
async function queued(p: Promise<unknown>, ms = 4000): Promise<void> {
  await Promise.race([p, new Promise(r => setTimeout(r, ms))])
}

/** The first value of a listener, or [fallback] if none comes soon. */
function firstOf<T>(watch: (cb: (v: T) => void) => Unsubscribe, fallback: T, ms = 1500): Promise<T> {
  return new Promise(resolve => {
    let stop: Unsubscribe | undefined
    const done = (v: T) => { clearTimeout(timer); resolve(v); queueMicrotask(() => stop?.()) }
    const timer = setTimeout(() => done(fallback), ms)
    stop = watch(done)
  })
}

const numOrNull = (v: unknown): number | null => (typeof v === 'number' ? v : null)

const ITEM_STATES: ItemState[] = ['NOT_PICKED', 'PICKED', 'NOT_FOUND']
const SESSION_STATES: SessionState[] = ['PREPARE', 'SHOPPING', 'FINISHED']

export const toList = (d: DocumentSnapshot): ShoppingList => listFrom(d.id, d.data() ?? {})
export const toItem = (d: DocumentSnapshot): GroceryItem => itemFrom(d.id, d.data() ?? {})

export function toSession(listId: string, d: DocumentSnapshot): ShoppingSession {
  const x = d.data() ?? {}
  const itemStates: Record<string, ItemState> = {}
  for (const [k, v] of Object.entries((x.itemStates as Record<string, unknown>) ?? {})) {
    if (ITEM_STATES.includes(v as ItemState)) itemStates[k] = v as ItemState
  }
  const pickedQty: Record<string, number> = {}
  for (const [k, v] of Object.entries((x.pickedQty as Record<string, unknown>) ?? {})) if (typeof v === 'number') pickedQty[k] = v
  const pickedAt = numbers(x.pickedAt)
  const group: TripPart[] = Array.isArray(x.group)
    ? x.group.filter((p: unknown): p is TripPart => !!p && typeof (p as TripPart).listId === 'string' && typeof (p as TripPart).sessionId === 'string')
      .map((p: TripPart) => ({ listId: p.listId, sessionId: p.sessionId }))
    : []
  const order = strings(x.categoryOrder)
  return {
    id: d.id,
    listId,
    state: SESSION_STATES.includes(x.state) ? x.state : 'PREPARE',
    storeId: strOrNull(x.storeId),
    storeName: strOrNull(x.storeName),
    categoryOrder: order.length ? order : DEFAULT_ORDER,
    itemStates,
    pickedQty,
    pickedAt,
    itemOrder: numbers(x.itemOrder),
    startedBy: str(x.startedBy),
    startedByName: str(x.startedByName),
    movedByName: strOrNull(x.movedByName),
    startedAt: num(x.startedAt),
    finishedAt: numOrNull(x.finishedAt),
    price: numOrNull(x.price),
    pickedCount: num(x.pickedCount),
    notFoundCount: num(x.notFoundCount),
    totalCount: num(x.totalCount),
    shoppingStartedAt: numOrNull(x.shoppingStartedAt),
    shoppingElapsedMs: num(x.shoppingElapsedMs),
    group,
  }
}

/** A map of numbers (anything else in it is dropped). */
function numbers(x: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (typeof v === 'number' && Number.isFinite(v)) out[k] = v
  return out
}

/**
 * Firestore layout:
 *  lists/{listId}                      name, emoji, ownerId, memberEmails[], memberNames{}, itemCount, activeSessionId
 *  lists/{listId}/items/{itemId}       name, category, quantity, unit, picture, noNeed, barcode, note
 *  lists/{listId}/sessions/{sessionId} state, store, categoryOrder, itemOrder{}, itemStates{}, pickedQty{}, pickedAt{}, group[], price...
 *  lists/{listId}/inbox/{entryId}      voice items from the Keep bridge
 *  users/{uid}/stores/{storeId}        name, categoryOrder, itemOrder{}
 *  users/{uid}/frequent/{key}          name, category, unit, picture, count
 *  voiceSettings/{email}               listId (read by the Keep bridge)
 *  connections/{uid}/apps/{id}         app, status, createdAt (assistants the user connected; see connector/)
 */
export class ShoppingRepo {
  constructor(
    private readonly db: Firestore,
    private readonly me: () => AppUser,
    private readonly now: () => number = Date.now,
  ) {}

  private lists = () => collection(this.db, 'lists')
  private listRef = (id: string) => doc(this.db, 'lists', id)
  private items = (listId: string) => collection(this.db, 'lists', listId, 'items')
  private sessions = (listId: string) => collection(this.db, 'lists', listId, 'sessions')
  private sessionRef = (p: TripPart) => doc(this.db, 'lists', p.listId, 'sessions', p.sessionId)
  private userCol = (name: string) => collection(this.db, 'users', this.me().uid, name)

  /** A list made a moment ago may not be on the server yet, which refuses to show it: try once more when it is. */
  private patiently(listen: (onError: (e: unknown) => void) => Unsubscribe, failed: () => void): Unsubscribe {
    let ended = false
    const fail = (e: unknown) => { console.warn('listener failed', e); if (!ended) failed() }
    let stop = listen(e => {
      if ((e as { code?: string }).code !== 'permission-denied') { fail(e); return }
      void waitForPendingWrites(this.db).catch(() => {}).then(() => { if (!ended) stop = listen(fail) })
    })
    return () => { ended = true; stop() }
  }

  private watchQuery<T>(q: Query, map: (d: DocumentSnapshot) => T | null, cb: (rows: T[]) => void): Unsubscribe {
    return this.patiently(onError => onSnapshot(q, snap => cb(snap.docs.map(map).filter((x): x is T => x !== null)), onError), () => cb([]))
  }

  private watchDoc<T>(ref: DocumentReference, map: (d: DocumentSnapshot) => T, cb: (v: T | null) => void): Unsubscribe {
    return this.patiently(onError => onSnapshot(ref, snap => cb(snap.exists() ? map(snap) : null), onError), () => cb(null))
  }

  // ---------- Lists ----------
  watchLists(cb: (lists: ShoppingList[]) => void): Unsubscribe {
    return this.watchQuery(query(this.lists(), where('memberEmails', 'array-contains', normalizeEmail(this.me().email))), toList, cb)
  }

  watchList(listId: string, cb: (l: ShoppingList | null) => void): Unsubscribe {
    return this.watchDoc(this.listRef(listId), toList, cb)
  }

  async createList(name: string, emoji: string): Promise<string> {
    const u = this.me()
    const email = normalizeEmail(u.email)
    const ref = doc(this.lists())
    const t = this.now()
    await queued(setDoc(ref, {
      name, emoji, ownerId: u.uid, ownerEmail: email, memberEmails: [email], memberNames: { [email]: u.displayName },
      itemCount: 0, activeSessionId: null, createdAt: t, updatedAt: t,
    }))
    return ref.id
  }

  /** Copies the list and its items into a new, unshared list owned by the current user. */
  async duplicateList(listId: string, name: string, emoji: string): Promise<string> {
    const source = await getDocs(this.items(listId))
    // Two writes: the rules check item access against the list as it was before a batch commits.
    const newId = await this.createList(name, emoji)
    if (!source.empty) {
      const t = this.now()
      const batch = writeBatch(this.db)
      source.docs.forEach(d => batch.set(doc(this.items(newId)), { ...d.data(), addedBy: this.me().displayName, createdAt: t }))
      batch.update(this.listRef(newId), { itemCount: source.size, updatedAt: t })
      await queued(batch.commit())
    }
    return newId
  }

  async renameList(listId: string, name: string, emoji: string) {
    await queued(updateDoc(this.listRef(listId), { name, emoji, updatedAt: this.now() }))
  }

  async deleteList(listId: string) {
    const batch = writeBatch(this.db)
    for (const sub of ['items', 'sessions', 'inbox']) {
      const snap = await getDocs(collection(this.db, 'lists', listId, sub)).catch(() => null)
      snap?.docs.forEach(d => batch.delete(d.ref))
    }
    batch.delete(this.listRef(listId))
    await batch.commit()
  }

  async leaveList(listId: string) {
    const email = normalizeEmail(this.me().email)
    await updateDoc(this.listRef(listId), new FieldPath('memberEmails'), arrayRemove(email), new FieldPath('memberNames', email), deleteField())
  }

  /** [name] is known when someone just removed is put back. */
  async shareList(listId: string, email: string, name?: string) {
    const e = normalizeEmail(email)
    await queued(updateDoc(this.listRef(listId), new FieldPath('memberEmails'), arrayUnion(e), 'updatedAt', this.now(),
      ...(name ? [new FieldPath('memberNames', e), name] : [])))
  }

  async unshareList(listId: string, email: string) {
    const e = normalizeEmail(email)
    await queued(updateDoc(this.listRef(listId), new FieldPath('memberEmails'), arrayRemove(e), new FieldPath('memberNames', e), deleteField()))
  }

  /** Records the signed-in user's display name on a list they were invited to. */
  async registerMyName(list: ShoppingList) {
    const u = this.me()
    const e = normalizeEmail(u.email)
    if (list.memberNames[e] === u.displayName) return
    await queued(updateDoc(this.listRef(list.id), new FieldPath('memberNames', e), u.displayName))
  }

  // ---------- Items ----------
  watchItems(listId: string, cb: (items: GroceryItem[]) => void): Unsubscribe {
    return this.watchQuery(query(this.items(listId), orderBy('createdAt')), toItem, cb)
  }

  private rememberItem(batch: ReturnType<typeof writeBatch>, item: GroceryItem, bumpCount: boolean) {
    const key = frequentKey(item.name)
    if (!key) return
    const data: DocumentData = { name: item.name, category: item.category, unit: item.unit }
    if (bumpCount) { data.count = increment(1); data.lastUsed = this.now() }
    if (item.picture) data.picture = item.picture
    batch.set(doc(this.userCol('frequent'), key), data, { merge: true })
  }

  async addItem(listId: string, item: GroceryItem): Promise<string> {
    const ref = doc(this.items(listId))
    const batch = writeBatch(this.db)
    batch.set(ref, itemData({ ...item, addedBy: this.me().displayName, createdAt: this.now() }))
    batch.update(this.listRef(listId), { itemCount: increment(1), updatedAt: this.now() })
    this.rememberItem(batch, item, true)
    await queued(batch.commit())
    return ref.id
  }

  async updateItem(listId: string, item: GroceryItem) {
    const batch = writeBatch(this.db)
    batch.set(doc(this.items(listId), item.id), itemData(item))
    batch.update(this.listRef(listId), { updatedAt: this.now() })
    this.rememberItem(batch, item, false)
    await queued(batch.commit())
  }

  async setNoNeed(listId: string, itemId: string, noNeed: boolean) {
    const batch = writeBatch(this.db)
    batch.update(doc(this.items(listId), itemId), { noNeed })
    batch.update(this.listRef(listId), { updatedAt: this.now() })
    await queued(batch.commit())
  }

  async deleteItem(listId: string, itemId: string) {
    const batch = writeBatch(this.db)
    batch.delete(doc(this.items(listId), itemId))
    batch.update(this.listRef(listId), { itemCount: increment(-1), updatedAt: this.now() })
    await queued(batch.commit())
  }

  /** Adds items, merging any that are already on the list (by name) into the existing entry. */
  async addOrMerge(listId: string, current: GroceryItem[], newItems: GroceryItem[]): Promise<AddResult> {
    const names: string[] = []
    const merged: string[] = []
    // The same thing asked for twice in one go becomes one entry first.
    const wanted: GroceryItem[] = []
    for (const item of newItems) {
      const twice = findDuplicate(wanted, item.name)
      if (twice) wanted[wanted.indexOf(twice)] = mergeItems(twice, item)
      else wanted.push(item)
    }
    // All writes apply locally at once, so a long list isn't lost or slowed down by a poor connection.
    await Promise.all(wanted.map(item => {
      names.push(item.name)
      const dup = findDuplicate(current, item.name)
      if (!dup) return this.addItem(listId, item)
      merged.push(dup.name)
      return this.updateItem(listId, mergeItems(dup, item))
    }))
    return { names, merged }
  }

  // ---------- Trips (sessions) ----------
  watchSession(p: TripPart, cb: (s: ShoppingSession | null) => void): Unsubscribe {
    return this.watchDoc(this.sessionRef(p), d => toSession(p.listId, d), cb)
  }

  watchHistory(listId: string, cb: (s: ShoppingSession[]) => void): Unsubscribe {
    return this.watchQuery(query(this.sessions(listId), where('state', '==', 'FINISHED')), d => toSession(listId, d), cb)
  }

  /**
   * Starts a trip over one or more lists: one session per list, linked by a shared `group`.
   * A single list that is already being shopped joins that trip. With several lists, any list that is
   * already being shopped makes the whole call fail with [TripConflictError].
   * @return the first list's part of the trip.
   */
  async startTrip(listIds: string[], store: Store | null, state: 'PREPARE' | 'SHOPPING' = 'PREPARE'): Promise<TripPart> {
    if (!listIds.length) throw new Error('No lists')
    const u = this.me()
    return runTransaction(this.db, async tx => {
      const busy: string[] = []
      for (const listId of listIds) {
        const list = await tx.get(this.listRef(listId))
        const active = list.get('activeSessionId')
        if (typeof active !== 'string') continue
        const s = await tx.get(doc(this.sessions(listId), active))
        if (s.exists() && s.get('state') !== 'FINISHED') {
          if (listIds.length === 1) return { listId, sessionId: active }
          busy.push(listId)
        }
      }
      if (busy.length) throw new TripConflictError(busy)
      const parts: TripPart[] = listIds.map(listId => ({ listId, sessionId: doc(this.sessions(listId)).id }))
      const t = this.now()
      for (const p of parts) {
        tx.set(this.sessionRef(p), {
          listId: p.listId, state, shoppingStartedAt: state === 'SHOPPING' ? t : null, storeId: store?.id ?? null, storeName: store?.name ?? null,
          categoryOrder: store?.categoryOrder ?? DEFAULT_ORDER, itemOrder: store?.itemOrder ?? {}, itemStates: {}, pickedQty: {}, pickedAt: {},
          group: parts.length > 1 ? parts : [], startedBy: u.uid, startedByName: u.displayName, startedAt: t,
        })
        tx.update(this.listRef(p.listId), { activeSessionId: p.sessionId, updatedAt: t })
      }
      return parts[0]
    })
  }

  /** The trip I'm in the middle of, if any (started by me after [since]). Gives up quickly on a bad connection. */
  async myActiveTrip(lists: ShoppingList[], since: number): Promise<TripPart | null> {
    const parts = lists.filter(l => l.activeSessionId).map(l => ({ listId: l.id, sessionId: l.activeSessionId! }))
    const sessions = await Promise.all(parts.map(p => firstOf<ShoppingSession | null>(cb => this.watchSession(p, cb), null)))
    const i = sessions.findIndex(s => s && s.state !== 'FINISHED' && s.startedBy === this.me().uid && s.startedAt > since)
    return i < 0 ? null : parts[i]
  }

  /** My stores, once. */
  getStores(): Promise<Store[]> {
    return firstOf<Store[]>(cb => this.watchStores(cb), [])
  }

  private nameIfNotShopper = (s: ShoppingSession) => (s.startedBy === this.me().uid ? null : this.me().displayName)

  private stopwatchFields(first: ShoppingSession | undefined, state: SessionState) {
    const w = stopwatchAfter(first ?? { shoppingElapsedMs: 0, shoppingStartedAt: null }, state, this.now())
    return { shoppingStartedAt: w.startedAt, shoppingElapsedMs: w.elapsedMs }
  }

  /** Moves every part of a trip to [state] together; the stopwatch follows the first part. */
  async setTripState(sessions: ShoppingSession[], state: SessionState) {
    const timer = this.stopwatchFields(sessions[0], state)
    const batch = writeBatch(this.db)
    sessions.forEach(s => batch.update(this.sessionRef({ listId: s.listId, sessionId: s.id }), { state, movedByName: this.nameIfNotShopper(s), ...timer }))
    await queued(batch.commit())
  }

  async changeTripStore(sessions: ShoppingSession[], store: Store | null) {
    const batch = writeBatch(this.db)
    sessions.forEach(s =>
      batch.update(this.sessionRef({ listId: s.listId, sessionId: s.id }), {
        storeId: store?.id ?? null, storeName: store?.name ?? null, categoryOrder: store?.categoryOrder ?? DEFAULT_ORDER,
        itemOrder: store?.itemOrder ?? {},
      }),
    )
    await queued(batch.commit())
  }

  /**
   * [pickedQty] records taking less than asked ("4 of 5"); null clears it. [pickedAt] keeps an earlier
   * pick time when re-marking an item that was already picked.
   */
  async setItemState(p: TripPart, itemId: string, state: ItemState, pickedQty: number | null = null, pickedAt: number | null = null) {
    await queued(updateDoc(
      this.sessionRef(p),
      new FieldPath('itemStates', itemId), state,
      new FieldPath('pickedQty', itemId), state === 'PICKED' && pickedQty != null ? pickedQty : deleteField(),
      new FieldPath('pickedAt', itemId), state === 'PICKED' ? (pickedAt ?? this.now()) : deleteField(),
    ))
  }

  /**
   * Finishes and logs every part of a trip. The price is recorded once, on the first part, so a
   * multi-list trip isn't counted twice. [mode] says what happens to the bought items (see [FinishMode]).
   */
  /**
   * Finishes every part of a trip. When [receipts] is on, also publishes a purchase receipt per list
   * (`receipts/{listId}_{sessionId}`), readable by that list's members, for other apps such as Diners.
   */
  async finishTrip(
    parts: { session: ShoppingSession; rows: TripItem[]; list?: ShoppingList }[],
    price: number | null,
    mode: FinishMode,
    receipts = false,
  ) {
    const t = this.now()
    const me = this.me()
    const timer = this.stopwatchFields(parts[0]?.session, 'FINISHED')
    const batch = writeBatch(this.db)
    parts.forEach(({ session, rows, list }, i) => {
      const p = progress(rows)
      const plan = finishPlan(rows, mode)
      batch.update(this.sessionRef({ listId: session.listId, sessionId: session.id }), {
        state: 'FINISHED', movedByName: this.nameIfNotShopper(session), price: i === 0 ? price : null, finishedAt: t,
        pickedCount: p.picked, notFoundCount: p.notFound, totalCount: p.total, ...timer,
      })
      plan.deleteIds.forEach(id => batch.delete(doc(this.items(session.listId), id)))
      plan.noNeedIds.forEach(id => batch.update(doc(this.items(session.listId), id), { noNeed: true }))
      plan.reduce.forEach(r => batch.update(doc(this.items(session.listId), r.id), { quantity: r.quantity }))
      batch.update(this.listRef(session.listId), {
        activeSessionId: null, updatedAt: t, itemCount: increment(-plan.deleteIds.length),
      })
      const items = receiptItems(rows)
      if (receipts && list && items.length) {
        batch.set(doc(this.db, 'receipts', `${session.listId}_${session.id}`), {
          v: 1,
          tripId: parts[0].session.id,
          listId: session.listId,
          sessionId: session.id,
          listName: list.name,
          listEmoji: list.emoji,
          storeName: session.storeName,
          finishedAt: t,
          shopperUid: me.uid,
          shopperEmail: normalizeEmail(me.email),
          shopperName: me.displayName,
          recipients: list.memberEmails.map(normalizeEmail),
          items,
        })
      }
    })
    await queued(batch.commit())
  }

  /** Sets or corrects what a finished trip cost (null = not known). */
  async setTripPrice(p: TripPart, price: number | null) {
    await queued(updateDoc(this.sessionRef(p), { price }))
  }

  async cancelTrip(sessions: ShoppingSession[]) {
    const batch = writeBatch(this.db)
    sessions.forEach(s => {
      batch.delete(this.sessionRef({ listId: s.listId, sessionId: s.id }))
      batch.update(this.listRef(s.listId), {
        activeSessionId: null, cancelledTrip: { sessionId: s.id, by: this.me().displayName }, updatedAt: this.now(),
      })
    })
    await queued(batch.commit())
  }

  /** Who cancelled a trip that is gone, if it was the last one cancelled on its list. */
  async whoCancelled(p: TripPart): Promise<string | null> {
    const c = toList(await getDoc(this.listRef(p.listId))).cancelledTrip
    return c?.sessionId === p.sessionId ? c.by : null
  }

  // ---------- Stores ----------
  watchStores(cb: (stores: Store[]) => void): Unsubscribe {
    return this.watchQuery(query(this.userCol('stores'), orderBy('name')), d => {
      const order = strings(d.get('categoryOrder'))
      return { id: d.id, name: str(d.get('name')), categoryOrder: order.length ? order : DEFAULT_ORDER, itemOrder: numbers(d.get('itemOrder')) }
    }, cb)
  }

  async saveStore(store: Store): Promise<string> {
    const ref = store.id ? doc(this.userCol('stores'), store.id) : doc(this.userCol('stores'))
    // Merge, so editing the name or aisles keeps what the store has learned about item order.
    await queued(setDoc(ref, { name: store.name, categoryOrder: store.categoryOrder }, { merge: true }))
    return ref.id
  }

  /** Saves what a trip taught one of my stores about where items are (see learnItemOrder). */
  async saveItemOrder(storeId: string, itemOrder: Record<string, number>) {
    await queued(updateDoc(doc(this.userCol('stores'), storeId), { itemOrder }))
  }

  async deleteStore(storeId: string) {
    await queued(deleteDoc(doc(this.userCol('stores'), storeId)))
  }

  // ---------- Suggestions from the user's own history ----------
  watchFrequent(cb: (items: FrequentItem[]) => void): Unsubscribe {
    return this.watchQuery(query(this.userCol('frequent'), orderBy('count', 'desc'), limit(60)), d => {
      const name = d.get('name')
      if (typeof name !== 'string') return null
      return { name, category: toCategory(d.get('category')), unit: toUnit(d.get('unit')), picture: strOrNull(d.get('picture')), count: num(d.get('count'), 1) }
    }, cb)
  }

  // ---------- Voice inbox (Google Home -> Google Keep -> Keep bridge) ----------
  /** Unlike the other listeners this one reports errors (e.g. a list not yet on the server) so callers can retry. */
  watchInbox(listId: string, cb: (entries: InboxEntry[]) => void, onError: (e: unknown) => void): Unsubscribe {
    return onSnapshot(
      collection(this.db, 'lists', listId, 'inbox'),
      snap => cb(snap.docs.map(d => ({ id: d.id, text: str(d.get('text')), source: str(d.get('source')), createdAt: num(d.get('createdAt')) }))),
      onError,
    )
  }

  /** Removes the entry if it's still there. @return true if this call removed it (so this device adds it). */
  async claimInboxEntry(listId: string, entryId: string): Promise<boolean> {
    const ref = doc(this.db, 'lists', listId, 'inbox', entryId)
    return runTransaction(this.db, async tx => {
      if (!(await tx.get(ref)).exists()) return false
      tx.delete(ref)
      return true
    })
  }

  private voiceRef = () => doc(this.db, 'voiceSettings', normalizeEmail(this.me().email))

  watchVoiceListId(cb: (listId: string | null) => void): Unsubscribe {
    return this.watchDoc(this.voiceRef(), d => strOrNull(d.get('listId')), v => cb(v ?? null))
  }

  async setVoiceListId(listId: string | null) {
    await queued(setDoc(this.voiceRef(), { listId, updatedAt: this.now() }))
  }

  // ---------- Connected assistants (see connector/) ----------
  private connections = () => collection(this.db, 'connections', this.me().uid, 'apps')

  watchConnections(cb: (c: Connection[]) => void): Unsubscribe {
    return this.watchQuery(query(this.connections(), where('status', '==', 'active')),
      d => ({ id: d.id, app: str(d.get('app')), createdAt: num(d.get('createdAt')) }),
      rows => cb(rows.sort((a, b) => b.createdAt - a.createdAt)))
  }

  /** Cuts off access at once: the connector checks for this on every request. Waits for the server, so it's really done. */
  async disconnect(id: string) {
    await deleteDoc(doc(this.connections(), id))
  }
}
