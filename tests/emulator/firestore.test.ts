import {
  assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import { collection, doc, type Firestore, getDoc, getDocs, setDoc, updateDoc, deleteDoc, orderBy, query, where } from 'firebase/firestore'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { ShoppingRepo, TripConflictError } from '../../src/data/repo'
import { tripItems } from '../../src/domain/session'
import { type AppUser, type GroceryItem, newItem, type ShoppingList, type ShoppingSession, type TripPart } from '../../src/model'

// Runs against the Firebase emulators: `npm run test:emulator`.
let env: RulesTestEnvironment
const alice: AppUser = { uid: 'alice', email: 'alice@example.com', displayName: 'Alice', photoUrl: null }
const bob: AppUser = { uid: 'bob', email: 'bob@example.com', displayName: 'Bob', photoUrl: null }
const eve: AppUser = { uid: 'eve', email: 'eve@example.com', displayName: 'Eve', photoUrl: null }

const dbFor = (u: AppUser, verified = true) =>
  env.authenticatedContext(u.uid, { email: u.email, email_verified: verified }).firestore() as unknown as Firestore
const repoFor = (u: AppUser) => new ShoppingRepo(dbFor(u), () => u)

/** Waits for the first snapshot of a listener. */
function first<T>(watch: (cb: (v: T) => void) => () => void): Promise<T> {
  return new Promise(resolve => {
    let stop: (() => void) | undefined
    let done = false
    stop = watch(v => {
      if (done) return
      done = true
      setTimeout(() => stop?.())
      resolve(v)
    })
  })
}

const sessionOf = (r: ShoppingRepo, p: TripPart) => first<ShoppingSession | null>(cb => r.watchSession(p, cb)).then(s => s!)
const itemsOf = (r: ShoppingRepo, listId: string) => first<GroceryItem[]>(cb => r.watchItems(listId, cb))

beforeAll(async () => {
  const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':')
  env = await initializeTestEnvironment({
    projectId: 'demo-supermarkit',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host, port: Number(port) },
  })
})
afterAll(() => env?.cleanup())
beforeEach(() => env.clearFirestore())

describe('security rules', () => {
  it('lets only members see a list and its items and trips', async () => {
    const a = repoFor(alice)
    const id = await a.createList('Home', '🏠')
    await a.addItem(id, newItem({ name: 'Milk' }))
    const eveDb = dbFor(eve)
    await assertFails(getDoc(doc(eveDb, 'lists', id)))
    await assertFails(getDocs(collection(eveDb, 'lists', id, 'items')))
    await assertFails(setDoc(doc(eveDb, 'lists', id, 'items', 'x'), { name: 'Spam' }))
    await assertFails(setDoc(doc(eveDb, 'lists', id, 'sessions', 'x'), { state: 'PREPARE' }))

    await a.shareList(id, 'BOB@example.com')
    const bobDb = dbFor(bob)
    await assertSucceeds(getDoc(doc(bobDb, 'lists', id)))
    await assertSucceeds(getDocs(collection(bobDb, 'lists', id, 'items')))
  })

  it('lets only the person see and disconnect their assistants', async () => {
    const path = ['connections', 'alice', 'apps', 'x'] as const
    await assertSucceeds(setDoc(doc(dbFor(alice), ...path), { app: 'Claude', status: 'active', turn: 1, createdAt: 5 }))
    await assertFails(getDoc(doc(dbFor(eve), ...path)))
    await assertFails(setDoc(doc(dbFor(eve), ...path), { app: 'Evil', status: 'active' }))
    await assertFails(getDoc(doc(dbFor(alice, false), ...path)))
    const a = repoFor(alice)
    expect(await first(cb => a.watchConnections(cb))).toEqual([{ id: 'x', app: 'Claude', createdAt: 5 }])
    await a.disconnect('x')
    expect((await getDoc(doc(dbFor(alice), ...path))).exists()).toBe(false)
  })

  it('rejects unverified emails', async () => {
    const id = await repoFor(alice).createList('Home', '🏠')
    await assertFails(getDoc(doc(dbFor(alice, false), 'lists', id)))
  })

  it('never lets a member take over or remove the owner', async () => {
    const a = repoFor(alice)
    const id = await a.createList('Home', '🏠')
    await a.shareList(id, bob.email)
    const bobDb = dbFor(bob)
    await assertFails(updateDoc(doc(bobDb, 'lists', id), { ownerEmail: bob.email }))
    await assertFails(updateDoc(doc(bobDb, 'lists', id), { ownerId: bob.uid }))
    await assertFails(updateDoc(doc(bobDb, 'lists', id), { memberEmails: [bob.email] }))
    await assertFails(deleteDoc(doc(bobDb, 'lists', id)))
    await assertSucceeds(updateDoc(doc(bobDb, 'lists', id), { name: 'Renamed' }))
  })

  it("won't create a list in someone else's name", async () => {
    const eveDb = dbFor(eve)
    await assertFails(setDoc(doc(eveDb, 'lists', 'x'), { ownerId: 'alice', ownerEmail: alice.email, memberEmails: [eve.email] }))
    await assertFails(setDoc(doc(eveDb, 'lists', 'y'), { ownerId: 'eve', ownerEmail: alice.email, memberEmails: [eve.email, alice.email] }))
  })

  it('keeps stores, history and voice settings private', async () => {
    const a = repoFor(alice)
    await a.saveStore({ id: 's1', name: 'Shop', categoryOrder: [], itemOrder: {} })
    await a.setVoiceListId('L')
    const eveDb = dbFor(eve)
    await assertFails(getDoc(doc(eveDb, 'users', 'alice', 'stores', 's1')))
    await assertFails(getDoc(doc(eveDb, 'voiceSettings', alice.email)))
    await assertSucceeds(getDoc(doc(dbFor(alice), 'voiceSettings', alice.email)))
  })
})

describe('repository', () => {
  it('starts shopping at once and finds my running trip, not someone else\'s', async () => {
    const a = repoFor(alice), b = repoFor(bob)
    const listId = await a.createList('Now', '🛒')
    await a.shareList(listId, bob.email)
    const part = await a.startTrip([listId], null, 'SHOPPING')
    const s = await first<ShoppingSession | null>(cb => a.watchSession(part, cb))
    expect(s).toMatchObject({ state: 'SHOPPING' })
    expect(s!.shoppingStartedAt).toBeGreaterThan(0)
    const lists = await first<ShoppingList[]>(cb => a.watchLists(ls => { if (ls.some(l => l.activeSessionId)) cb(ls) }))
    expect(await a.myActiveTrip(lists, 0)).toEqual(part)
    expect(await a.myActiveTrip(lists, Date.now() + 1000)).toBeNull()
    expect(await b.myActiveTrip(lists, 0)).toBeNull()
  })

  it('adds a whole message at once, joining things asked for twice', async () => {
    const a = repoFor(alice)
    const listId = await a.createList('Message', '🛒')
    const r = await a.addOrMerge(listId, [], [newItem({ name: 'Milk' }), newItem({ name: 'Bread' }), newItem({ name: 'milk', quantity: 2 })])
    expect(r.names).toEqual(['Milk', 'Bread'])
    const snap = await getDocs(collection(dbFor(alice), 'lists', listId, 'items'))
    expect(Object.fromEntries(snap.docs.map(d => [d.get('name'), d.get('quantity')]))).toEqual({ Milk: 3, Bread: 1 })
    expect((await getDoc(doc(dbFor(alice), 'lists', listId))).get('itemCount')).toBe(2)
  })

  it('remembers where items are in a store, even after the store is edited', async () => {
    const a = repoFor(alice)
    const id = await a.saveStore({ id: '', name: 'Shop', categoryOrder: ['dairy'], itemOrder: {} })
    await a.saveItemOrder(id, { milk: 0.2, bread: 0.8 })
    await a.saveStore({ id, name: 'Shop 2', categoryOrder: ['produce'], itemOrder: {} })
    const snap = await getDoc(doc(dbFor(alice), 'users', 'alice', 'stores', id))
    expect(snap.data()).toEqual({ name: 'Shop 2', categoryOrder: ['produce'], itemOrder: { milk: 0.2, bread: 0.8 } })
  })

  it('marks items "no need", merges re-added ones back and keeps their note', async () => {
    const a = repoFor(alice)
    const id = await a.createList('Home', '🏠')
    const milkId = await a.addItem(id, newItem({ name: 'Milk', quantity: 2, note: '  Tnuva 3%\nthe blue carton  ' }))
    await a.setNoNeed(id, milkId, true)
    let items = await itemsOf(a, id)
    expect(items[0].noNeed).toBe(true)
    const r = await a.addOrMerge(id, items, [newItem({ name: 'milk', quantity: 3 })])
    expect(r.merged).toEqual(['Milk'])
    items = await itemsOf(a, id)
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ noNeed: false, quantity: 3, note: 'Tnuva 3%\nthe blue carton' })
  })

  it('runs a trip over two lists shared with different people', async () => {
    const a = repoFor(alice)
    const home = await a.createList('Home', '🏠')
    const party = await a.createList('Party', '🎉')
    await a.shareList(home, bob.email)
    const milk = await a.addItem(home, newItem({ name: 'Milk', quantity: 5 }))
    const bread = await a.addItem(home, newItem({ name: 'Bread' }))
    const cola = await a.addItem(home, newItem({ name: 'Cola', noNeed: true }))
    const chips = await a.addItem(party, newItem({ name: 'Chips' }))

    const part = await a.startTrip([home, party], null)
    const s1 = await sessionOf(a, part)
    expect(s1.group).toHaveLength(2)
    const other = s1.group.find(p => p.listId === party)!

    // Both lists are now busy: a new multi-list trip including one of them is refused, a single list joins.
    await expect(a.startTrip([home, party], null)).rejects.toBeInstanceOf(TripConflictError)
    expect(await a.startTrip([party], null)).toEqual(other)

    // Bob can follow his list's part of the trip, but not the party list's.
    const b = repoFor(bob)
    expect((await sessionOf(b, part)).group).toHaveLength(2)
    await assertFails(getDoc(doc(dbFor(bob), 'lists', party, 'sessions', other.sessionId)))

    const parts = () => Promise.all([sessionOf(a, part), sessionOf(a, other)])
    await a.setTripState(await parts(), 'SHOPPING')
    await a.setItemState(part, milk, 'PICKED', 4) // took 4 of 5
    await a.setItemState(part, bread, 'NOT_FOUND')
    await b.setItemState(other, chips, 'PICKED').catch(() => {}) // Bob has no access: ignored
    await a.setItemState(other, chips, 'PICKED')

    const [sa, sb] = await parts()
    expect(sa.state).toBe('SHOPPING')
    expect(sb.state).toBe('SHOPPING')
    expect(sa.pickedQty).toEqual({ [milk]: 4 })

    const rowsA = tripItems([{ session: sa, items: await itemsOf(a, home) }])
    const rowsB = tripItems([{ session: sb, items: await itemsOf(a, party) }])
    expect(rowsA.map(r => r.item.id)).not.toContain(cola)
    const lists = await first<ShoppingList[]>(cb => a.watchLists(cb))
    const listOf = (id: string) => lists.find(l => l.id === id)!
    await a.finishTrip([{ session: sa, rows: rowsA, list: listOf(home) }, { session: sb, rows: rowsB, list: listOf(party) }], 120, 'remove', true)

    // One receipt per list, readable only by that list's members.
    const homeReceipt = doc(dbFor(bob), 'receipts', `${home}_${sa.id}`)
    const r = (await assertSucceeds(getDoc(homeReceipt))).data()!
    expect(r).toMatchObject({ v: 1, tripId: sa.id, listId: home, shopperUid: 'alice', recipients: ['alice@example.com', 'bob@example.com'] })
    expect(r.items).toEqual([{ name: 'Milk', category: 'other', quantity: 4, unit: 'unit' }])
    await assertFails(getDoc(doc(dbFor(bob), 'receipts', `${party}_${sb.id}`)))
    await assertFails(getDoc(doc(dbFor(eve), 'receipts', `${home}_${sa.id}`)))
    // The same query Diners runs.
    const mine = await getDocs(query(collection(dbFor(bob), 'receipts'), where('recipients', 'array-contains', bob.email), orderBy('finishedAt', 'desc')))
    expect(mine.docs.map(d => d.id)).toEqual([`${home}_${sa.id}`])
    // Receipts are immutable; only the shopper may delete one.
    await assertFails(updateDoc(homeReceipt, { items: [] }))
    await assertFails(deleteDoc(homeReceipt))

    const homeItems = await itemsOf(a, home)
    expect(homeItems.find(i => i.id === milk)?.quantity).toBe(1) // 1 still missing
    expect(homeItems.find(i => i.id === bread)).toBeDefined() // not found: stays
    expect(homeItems.find(i => i.id === cola)?.noNeed).toBe(true)
    expect(await itemsOf(a, party)).toHaveLength(0)

    const [fa, fb] = await parts()
    expect(fa).toMatchObject({ state: 'FINISHED', price: 120, pickedCount: 1, notFoundCount: 1, totalCount: 2 })
    expect(fb).toMatchObject({ state: 'FINISHED', price: null, pickedCount: 1, totalCount: 1 })
    const homeList = await first<ShoppingList | null>(cb => a.watchList(home, cb))
    expect(homeList?.activeSessionId).toBeNull()
    expect(homeList?.itemCount).toBe(3)
  })

  it('refuses forged receipts', async () => {
    const a = repoFor(alice)
    const home = await a.createList('Home', '🏠')
    const part = await a.startTrip([home], null)
    const base = {
      v: 1, tripId: part.sessionId, listId: home, sessionId: part.sessionId, listName: 'Home', listEmoji: '🏠', storeName: null,
      finishedAt: 1, shopperUid: 'alice', shopperEmail: alice.email, shopperName: 'Alice', recipients: [alice.email], items: [],
    }
    const id = `${home}_${part.sessionId}`
    // Eve isn't a member: she can't publish a receipt for the list, even addressed to herself.
    await assertFails(setDoc(doc(dbFor(eve), 'receipts', id), { ...base, shopperUid: 'eve', shopperEmail: eve.email, recipients: [eve.email] }))
    // A member can't send it to people outside the list, or under another id or name.
    await assertFails(setDoc(doc(dbFor(alice), 'receipts', id), { ...base, recipients: [alice.email, eve.email] }))
    await assertFails(setDoc(doc(dbFor(alice), 'receipts', `${home}_other`), base))
    await assertFails(setDoc(doc(dbFor(alice), 'receipts', id), { ...base, shopperUid: 'bob' }))
    await assertSucceeds(setDoc(doc(dbFor(alice), 'receipts', id), base))
    await assertSucceeds(deleteDoc(doc(dbFor(alice), 'receipts', id)))
  })

  it('cancels every part of a trip', async () => {
    const a = repoFor(alice)
    const l1 = await a.createList('A', '🛒')
    const l2 = await a.createList('B', '🛒')
    const part = await a.startTrip([l1, l2], null)
    const s = await sessionOf(a, part)
    const sessions = await Promise.all(s.group.map(p => sessionOf(a, p)))
    await a.cancelTrip(sessions)
    expect(await first(cb => a.watchSession(part, cb))).toBeNull()
    expect((await first<ShoppingList | null>(cb => a.watchList(l2, cb)))?.activeSessionId).toBeNull()
  })

  it('says which other member moved or cancelled a trip', async () => {
    const a = repoFor(alice)
    const b = repoFor(bob)
    const id = await a.createList('Home', '🏠')
    await a.shareList(id, bob.email)
    const part = await a.startTrip([id], null, 'SHOPPING')
    await a.setTripState([await sessionOf(a, part)], 'PREPARE')
    expect((await sessionOf(a, part)).movedByName).toBeNull()
    await b.setTripState([await sessionOf(b, part)], 'SHOPPING')
    expect((await sessionOf(repoFor(alice), part)).movedByName).toBe('Bob')
    expect(await a.whoCancelled(part)).toBeNull()
    await b.cancelTrip([await sessionOf(b, part)])
    expect(await a.whoCancelled(part)).toBe('Bob')
  })

  it('puts a removed member back with their name', async () => {
    const a = repoFor(alice)
    const id = await a.createList('Home', '🏠')
    await a.shareList(id, bob.email, 'Bob')
    await a.unshareList(id, bob.email)
    await assertFails(getDoc(doc(dbFor(bob), 'lists', id)))
    await a.shareList(id, bob.email, 'Bob')
    expect((await getDoc(doc(dbFor(bob), 'lists', id))).data()).toMatchObject({ memberEmails: [alice.email, bob.email], memberNames: { [bob.email]: 'Bob' } })
  })

  it('reports a list the person may not see as gone', async () => {
    const id = await repoFor(alice).createList('Home', '🏠')
    expect(await first(cb => repoFor(eve).watchList(id, cb))).toBeNull()
  })

  it('lets a member leave and the owner delete', async () => {
    const a = repoFor(alice)
    const id = await a.createList('Home', '🏠')
    await a.addItem(id, newItem({ name: 'Milk' }))
    await a.shareList(id, bob.email)
    const b = repoFor(bob)
    expect((await first<ShoppingList[]>(cb => b.watchLists(cb))).map(l => l.name)).toEqual(['Home'])
    await b.leaveList(id)
    expect(await first<ShoppingList[]>(cb => b.watchLists(cb))).toEqual([])
    await a.deleteList(id)
    expect(await first<ShoppingList[]>(cb => a.watchLists(cb))).toEqual([])
  })
})
