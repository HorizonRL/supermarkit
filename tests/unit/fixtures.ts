import { type GroceryItem, newItem, type ShoppingSession, type TripRecord } from '../../src/model'

export const item = (p: Partial<GroceryItem> & { name: string }): GroceryItem => newItem(p)

export function session(p: Partial<ShoppingSession> = {}): ShoppingSession {
  return {
    id: 's', listId: 'L1', state: 'SHOPPING', storeId: null, storeName: null, categoryOrder: [], itemStates: {}, pickedQty: {}, pickedAt: {}, itemOrder: {},
    startedBy: 'u1', startedByName: 'Alice', movedByName: null, startedAt: 0, finishedAt: null, price: null, pickedCount: 0, notFoundCount: 0,
    totalCount: 0, shoppingStartedAt: null, shoppingElapsedMs: 0, group: [], ...p,
  }
}

let n = 0
export function trip(
  ts: number,
  price: number | null,
  o: { list?: string; store?: string; by?: string; elapsed?: number; group?: ShoppingSession['group']; id?: string } = {},
): TripRecord {
  const list = o.list ?? 'L1'
  return {
    session: session({
      id: o.id ?? `s${n++}`, listId: list, state: 'FINISHED', finishedAt: ts, startedAt: ts - 1000, price,
      storeId: o.store ?? null, storeName: o.store ? `Store ${o.store}` : null, startedBy: o.by ?? 'u1',
      startedByName: `Name ${o.by ?? 'u1'}`, shoppingElapsedMs: o.elapsed ?? 0, group: o.group ?? [],
    }),
    listId: list, listName: `List ${list}`, listEmoji: '🛒',
  }
}

/** Noon local time, so month boundaries don't depend on the machine's time zone. */
export const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12).getTime()
