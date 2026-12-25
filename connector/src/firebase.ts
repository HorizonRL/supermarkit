import type { Env, Session } from './env'
import type { FrequentItem, GroceryItem, ShoppingList } from '../../src/model'
import { toCategory, toUnit } from '../../src/model'
import { frequentKey, itemData, itemFrom, listFrom, num, strOrNull } from '../../src/domain/stored'

/**
 * Firestore and Firebase sign-in over plain HTTP, always with the user's own ID token.
 * There is no service account: firestore.rules apply here exactly as they do in the app.
 */
export class UserError extends Error {}
export class SignedOut extends Error {}

const jwt = (t: string) => {
  const s = atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(s, (c) => c.charCodeAt(0))))
}

/** Trades a Firebase refresh token for a fresh one-hour ID token. */
export async function freshIdToken(env: Env, refreshToken: string) {
  const r = await fetch(`${env.SECURETOKEN_URL || 'https://securetoken.googleapis.com'}/v1/token?key=${env.FIREBASE_API_KEY}`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken }),
  })
  // 403 is about our own API key (such as one limited to certain websites), not about the person.
  if (r.status === 400 || r.status === 401) throw new SignedOut('Firebase no longer accepts this sign-in')
  if (!r.ok) throw new Error(`Firebase sign-in error ${r.status}`)
  const j: any = await r.json()
  const c = jwt(j.id_token)
  if (!c.email || !c.email_verified) throw new SignedOut('This account has no verified email')
  return {
    idToken: j.id_token as string, refreshToken: j.refresh_token as string, uid: c.user_id as string, exp: c.exp as number,
    email: String(c.email).toLowerCase(), name: String(c.name || c.email),
  }
}

// ---------- Firestore's JSON format ----------
const toValue = (v: any): any =>
  v === null ? { nullValue: null }
  : typeof v === 'string' ? { stringValue: v }
  : typeof v === 'boolean' ? { booleanValue: v }
  : typeof v === 'number' ? (Number.isSafeInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
  : Array.isArray(v) ? { arrayValue: { values: v.map(toValue) } }
  : { mapValue: { fields: toFields(v) } }
const toFields = (o: Record<string, any>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, toValue(v)]))
const fromValue = (v: any): any =>
  'stringValue' in v ? v.stringValue
  : 'integerValue' in v ? Number(v.integerValue)
  : 'doubleValue' in v ? Number(v.doubleValue)
  : 'booleanValue' in v ? v.booleanValue
  : 'arrayValue' in v ? (v.arrayValue.values || []).map(fromValue)
  : 'mapValue' in v ? fromFields(v.mapValue.fields || {})
  : 'timestampValue' in v ? v.timestampValue : null
const fromFields = (f: Record<string, any>) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, fromValue(v)]))

type Auth = Pick<Session, 'idToken'>
const root = (env: Env) => `${env.FIRESTORE_URL || 'https://firestore.googleapis.com'}/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`

async function call(env: Env, s: Auth, path: string, init: RequestInit = {}) {
  const r = await fetch(root(env) + path, { ...init, headers: { Authorization: `Bearer ${s.idToken}`, 'Content-Type': 'application/json' } })
  if (r.ok) return { ok: true as const, json: (await r.json()) as any }
  const err: any = await r.json().catch(() => ({}))
  return { ok: false as const, status: r.status, code: String((Array.isArray(err) ? err[0] : err)?.error?.status || '') }
}

const docName = (env: Env, path: string) => `projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents${path}`

/** One write of a commit. [patch] changes only those fields; [add] adds to numbers. */
const write = (env: Env, path: string, patch: object, more: { add?: Record<string, number>; currentDocument?: object } = {}) => ({
  update: { name: docName(env, path), fields: toFields(patch) },
  updateMask: { fieldPaths: Object.keys(patch) },
  ...(more.add ? { updateTransforms: Object.entries(more.add).map(([fieldPath, n]) => ({ fieldPath, increment: { integerValue: String(n) } })) } : {}),
  ...(more.currentDocument ? { currentDocument: more.currentDocument } : {}),
})
const commit = (env: Env, s: Auth, writes: object[]) => call(env, s, ':commit', { method: 'POST', body: JSON.stringify({ writes }) })

/** Changes some fields of a document, only if it is still the version that was read. */
const patchIfUnchanged = (env: Env, s: Auth, path: string, updateTime: string, patch: object) =>
  commit(env, s, [write(env, path, patch, { currentDocument: { updateTime } })])

// ---------- lists ----------
const NOT_FOUND = 'No such list, or it is not shared with you. Use list_lists to see the lists you can open.'
const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/
const failed = (r: { status: number; code: string }) => new Error(`Firestore ${r.status} ${r.code}`)

export async function myLists(env: Env, s: Session): Promise<ShoppingList[]> {
  const r = await call(env, s, ':runQuery', { method: 'POST', body: JSON.stringify({ structuredQuery: {
    from: [{ collectionId: 'lists' }],
    where: { fieldFilter: { field: { fieldPath: 'memberEmails' }, op: 'ARRAY_CONTAINS', value: { stringValue: s.email } } },
  } }) })
  if (!r.ok) throw failed(r)
  return r.json.filter((x: any) => x.document).map((x: any) => listFrom(x.document.name.split('/').pop(), fromFields(x.document.fields || {})))
}

async function read(env: Env, s: Auth, path: string): Promise<Record<string, any> | null> {
  const r = await call(env, s, path)
  if (r.ok) return fromFields(r.json.fields || {})
  // Someone else's document and a missing one look the same on purpose.
  if (r.status === 404 || r.status === 403) return null
  throw failed(r)
}

export async function getList(env: Env, s: Session, id: string): Promise<ShoppingList> {
  const x = SAFE_ID.test(id) ? await read(env, s, `/lists/${id}`) : null
  if (!x) throw new UserError(NOT_FOUND)
  return listFrom(id, x)
}

/** The list the user chose for voice items in the app's settings, if any. */
export async function voiceListId(env: Env, s: Session): Promise<string | null> {
  return strOrNull((await read(env, s, `/voiceSettings/${encodeURIComponent(s.email)}`))?.listId)
}

export const readTrip = (env: Env, s: Session, listId: string, sessionId: string) => read(env, s, `/lists/${listId}/sessions/${encodeURIComponent(sessionId)}`)

/** Everything about an item except its picture, which can be a large embedded photo. */
const ITEM_FIELDS = ['name', 'category', 'quantity', 'unit', 'addedBy', 'createdAt', 'noNeed', 'barcode', 'note']
export interface StoredItem { item: GroceryItem; updateTime: string }

export async function getItems(env: Env, s: Session, listId: string): Promise<StoredItem[]> {
  const r = await call(env, s, `/lists/${listId}:runQuery`, { method: 'POST', body: JSON.stringify({ structuredQuery: {
    from: [{ collectionId: 'items' }], select: { fields: ITEM_FIELDS.map((fieldPath) => ({ fieldPath })) },
  } }) })
  if (!r.ok) throw r.status === 403 || r.status === 404 ? new UserError(NOT_FOUND) : failed(r)
  return r.json.filter((x: any) => x.document)
    .map((x: any) => ({ item: itemFrom(x.document.name.split('/').pop(), fromFields(x.document.fields || {})), updateTime: x.document.updateTime }))
    .sort((a: StoredItem, b: StoredItem) => a.item.createdAt - b.item.createdAt)
}

/** What the user's own history remembers about these names: usual type, unit and picture. */
export async function remembered(env: Env, s: Session, names: string[]): Promise<FrequentItem[]> {
  const keys = [...new Set(names.map(frequentKey).filter(Boolean))]
  if (!keys.length) return []
  const r = await call(env, s, ':batchGet', { method: 'POST', body: JSON.stringify({ documents: keys.map((k) => docName(env, `/users/${s.uid}/frequent/${k}`)) }) })
  if (!r.ok) throw failed(r)
  return r.json.filter((x: any) => x.found).map((x: any) => fromFields(x.found.fields || {})).filter((x: any) => typeof x.name === 'string')
    .map((x: any) => ({ name: x.name, category: toCategory(x.category), unit: toUnit(x.unit), picture: strOrNull(x.picture), count: num(x.count, 1) }))
}

/** What to change on a list: brand-new items, and fields of items as they were when read. */
export interface ListChange { create?: GroceryItem[]; patch?: { was: StoredItem; now: GroceryItem }[] }

/**
 * Works out a change from the newest items and saves it in one go. If someone edits one of the same
 * items in between, the change is worked out again on top of theirs instead of overwriting it.
 */
export async function changeItems(env: Env, s: Session, listId: string, plan: (items: StoredItem[]) => ListChange): Promise<Required<ListChange>> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { create = [], patch = [] } = plan(await getItems(env, s, listId))
    const now = Date.now()
    // The user's history: added items count as used once more; edited ones just update their details.
    const remember = (i: GroceryItem, used: boolean) => {
      const key = frequentKey(i.name)
      return key ? [write(env, `/users/${s.uid}/frequent/${key}`,
        { name: i.name, category: i.category, unit: i.unit, ...(i.picture ? { picture: i.picture } : {}), ...(used ? { lastUsed: now } : {}) },
        used ? { add: { count: 1 } } : {})] : []
    }
    const r = await commit(env, s, [
      ...create.flatMap((i) => [write(env, `/lists/${listId}/items/${i.id}`, itemData({ ...i, addedBy: s.name, createdAt: now }), { currentDocument: { exists: false } }), ...remember(i, true)]),
      ...patch.flatMap(({ was, now: { quantity, unit, noNeed, note, ...rest } }) => [
        write(env, `/lists/${listId}/items/${was.item.id}`, { quantity, unit, noNeed, note }, { currentDocument: { updateTime: was.updateTime } }),
        ...remember({ ...rest, quantity, unit, noNeed, note }, false)]),
      write(env, `/lists/${listId}`, { updatedAt: now }, { currentDocument: { exists: true }, ...(create.length ? { add: { itemCount: create.length } } : {}) }),
    ])
    if (r.ok) return { create, patch }
    if (r.status === 403) throw new UserError(NOT_FOUND)
    if (!['FAILED_PRECONDITION', 'ABORTED', 'NOT_FOUND'].includes(r.code)) throw failed(r)
  }
  throw new UserError('Someone else is changing these items right now. Try again in a moment.')
}

// ---------- connections (what "Disconnect" in the app removes) ----------
export interface Grant { app: string; status: 'pending' | 'active'; turn: number; createdAt: number }
const grantPath = (uid: string, id: string) => `/connections/${uid}/apps/${id}`

export async function readGrant(env: Env, s: Auth, uid: string, id: string): Promise<{ grant: Grant; updateTime: string } | null> {
  const r = await call(env, s, grantPath(uid, id))
  if (r.ok) return { grant: fromFields(r.json.fields) as Grant, updateTime: r.json.updateTime }
  if (r.status === 404 || r.status === 403 || r.status === 401) return null
  throw new Error(`Firestore ${r.status} ${r.code}`)
}
export async function createGrant(env: Env, s: Auth, uid: string, id: string, g: Grant) {
  const r = await call(env, s, `${grantPath(uid, id)}?currentDocument.exists=false`, { method: 'PATCH', body: JSON.stringify({ fields: toFields(g) }) })
  if (!r.ok) throw new Error(`Firestore ${r.status} ${r.code}`)
}
/** False when the grant changed since it was read (used twice, or disconnected). */
export async function changeGrant(env: Env, s: Auth, uid: string, id: string, updateTime: string, patch: Partial<Grant>) {
  const r = await patchIfUnchanged(env, s, grantPath(uid, id), updateTime, patch)
  if (r.ok) return true
  if (['FAILED_PRECONDITION', 'ABORTED', 'NOT_FOUND'].includes(r.code)) return false
  throw new Error(`Firestore ${r.status} ${r.code}`)
}
