import {
  type Category, CATEGORY_KEYS, DEFAULT_ORDER, type GroceryItem, type ItemState, type QtyUnit, type SessionState,
  type ShoppingSession,
} from '../model'
import { normalize } from './catalog'

export interface CategoryGroup<T> {
  category: Category
  items: T[]
}

/** One row of a trip: an item of one of the trip's lists, with its state in that list's session. */
export interface TripItem {
  /** Unique across lists: `${listId}/${itemId}`. */
  key: string
  listId: string
  item: GroceryItem
  state: ItemState
  /** Amount actually taken when less than the list asked for; null = all of it. */
  pickedQty: number | null
  /** When it was picked (for learning the store's layout); null when not picked or unknown. */
  pickedAt: number | null
}

export interface Progress {
  total: number
  picked: number
  notFound: number
  /** Items dealt with: picked or not found. */
  done: number
  remaining: number
  fraction: number
}

export interface Stopwatch {
  startedAt: number | null
  elapsedMs: number
}

/** Total time spent in the shopping state, including the stretch running now. */
export function shoppingElapsedMs(s: Pick<ShoppingSession, 'shoppingElapsedMs' | 'shoppingStartedAt'>, now: number): number {
  return s.shoppingElapsedMs + (s.shoppingStartedAt != null ? Math.max(0, now - s.shoppingStartedAt) : 0)
}

/** The stopwatch runs only while shopping: it starts on entering SHOPPING and banks the time on leaving it. */
export function stopwatchAfter(
  s: Pick<ShoppingSession, 'shoppingElapsedMs' | 'shoppingStartedAt'>,
  newState: SessionState,
  now: number,
): Stopwatch {
  if (newState === 'SHOPPING') {
    return s.shoppingStartedAt != null
      ? { startedAt: s.shoppingStartedAt, elapsedMs: s.shoppingElapsedMs }
      : { startedAt: now, elapsedMs: s.shoppingElapsedMs }
  }
  return { startedAt: null, elapsedMs: shoppingElapsedMs(s, now) }
}

/** 5:07, 12:00, 1:02:03. */
export function formatStopwatch(ms: number): string {
  const total = Math.floor(Math.max(0, ms) / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const sec = total % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`
}

/** Before this, a couple of quick taps would read as a wild speed. */
const PACE_AFTER_MS = 60_000

/** Items picked per minute of shopping, to one decimal; null while it's too early to tell. */
export function pace(picked: number, elapsedMs: number): number | null {
  if (picked === 0 || elapsedMs < PACE_AFTER_MS) return null
  return Math.round((picked / (elapsedMs / 60_000)) * 10) / 10
}

/**
 * Groups by type, with types ordered by the store's aisle order (unknown types last). Within a type,
 * items the store remembers ([itemOrder], see [learnItemOrder]) come first in the order they are usually
 * picked; the rest follow A-Z.
 */
export function groupByStoreOrder<T>(
  rows: T[],
  order: string[],
  itemOf: (row: T) => GroceryItem,
  itemOrder: ItemOrder = {},
): CategoryGroup<T>[] {
  const rank = new Map(order.map((k, i) => [k, i]))
  const byCat = new Map<Category, T[]>()
  for (const r of rows) {
    const c = itemOf(r).category
    byCat.set(c, [...(byCat.get(c) ?? []), r])
  }
  const catRank = (c: Category) => rank.get(c) ?? order.length + CATEGORY_KEYS.indexOf(c)
  const remembered = (r: T) => itemOrder[itemOrderKey(itemOf(r).name)] ?? Infinity
  const byName = (a: T, b: T) => itemOf(a).name.toLowerCase().localeCompare(itemOf(b).name.toLowerCase())
  return [...byCat.entries()]
    .sort(([a], [b]) => catRank(a) - catRank(b) || CATEGORY_KEYS.indexOf(a) - CATEGORY_KEYS.indexOf(b))
    .map(([category, list]) => ({
      category,
      items: [...list].sort((a, b) => {
        const ra = remembered(a), rb = remembered(b)
        return ra === rb ? byName(a, b) : ra < rb ? -1 : 1
      }),
    }))
}

/** A store's memory of where items are: item key ([itemOrderKey]) -> usual position in a trip, 0 (first) .. 1 (last). */
export type ItemOrder = Record<string, number>

/** Items a store remembers, at most; past that, items not picked on the latest trip are forgotten. */
export const ITEM_ORDER_MAX = 400

export const itemOrderKey = (name: string) => normalize(name).slice(0, 100)

/**
 * Learns from a trip where items are in the store: each picked item's place in the pick order (0..1) is
 * blended into what the store remembered, so one odd trip doesn't undo the usual order.
 */
export function learnItemOrder(prev: ItemOrder, rows: TripItem[]): ItemOrder {
  const picked = rows
    .filter(r => r.state === 'PICKED' && r.pickedAt != null)
    .sort((a, b) => a.pickedAt! - b.pickedAt!)
  const seen = new Map<string, number>()
  picked.forEach((r, i) => {
    const k = itemOrderKey(r.item.name)
    if (k && !seen.has(k)) seen.set(k, picked.length === 1 ? 0.5 : i / (picked.length - 1))
  })
  if (seen.size < 2) return prev
  const next: ItemOrder = {}
  const others = Object.entries(prev).filter(([k]) => !seen.has(k))
  for (const [k, v] of others.slice(Math.max(0, others.length + seen.size - ITEM_ORDER_MAX))) next[k] = v
  for (const [k, pos] of seen) {
    const old = prev[k]
    next[k] = Math.round((old == null ? pos : old * 0.4 + pos * 0.6) * 1000) / 1000
  }
  return next
}

/** Default grouping for the list editor (natural type order). */
export const groupForEditing = (items: GroceryItem[]) => groupByStoreOrder(items, DEFAULT_ORDER, i => i)

/** The rows of a trip: needed items only ("no need" items stay on the list but are left out of trips), or with [noNeed] only the others. */
export function tripItems(parts: { session: ShoppingSession; items: GroceryItem[] }[], noNeed = false): TripItem[] {
  return parts.flatMap(({ session, items }) =>
    items
      .filter(i => i.noNeed === noNeed)
      .map(item => ({
        key: `${session.listId}/${item.id}`,
        listId: session.listId,
        item,
        state: session.itemStates[item.id] ?? 'NOT_PICKED',
        pickedQty: session.pickedQty[item.id] ?? null,
        pickedAt: session.itemStates[item.id] === 'PICKED' ? session.pickedAt[item.id] ?? null : null,
      })),
  )
}

export function filterTrip(rows: TripItem[], query: string, categories: Set<Category>): TripItem[] {
  const q = normalize(query)
  return rows.filter(
    r =>
      (!q || normalize(r.item.name).includes(q)) &&
      (categories.size === 0 || categories.has(r.item.category)),
  )
}

export function progress(rows: TripItem[]): Progress {
  let picked = 0
  let notFound = 0
  for (const r of rows) {
    if (r.state === 'PICKED') picked++
    else if (r.state === 'NOT_FOUND') notFound++
  }
  const total = rows.length
  const done = picked + notFound
  return { total, picked, notFound, done, remaining: total - done, fraction: total === 0 ? 0 : done / total }
}

/** Tapping an item: not picked -> picked -> not picked. A "didn't find" item becomes picked. */
export function onTap(current: ItemState): ItemState {
  return current === 'PICKED' ? 'NOT_PICKED' : 'PICKED'
}

export function onToggleNotFound(current: ItemState): ItemState {
  return current === 'NOT_FOUND' ? 'NOT_PICKED' : 'NOT_FOUND'
}

export function canTransition(from: SessionState, to: SessionState): boolean {
  if (from === 'PREPARE') return to === 'SHOPPING'
  if (from === 'SHOPPING') return to === 'FINISHED' || to === 'PREPARE'
  return false
}

/** Items can only be marked while actually shopping. */
export const canMarkItems = (state: SessionState) => state === 'SHOPPING'

/**
 * What finishing a trip does to the bought items:
 * - `noNeed`: keep them on the list, marked "no need" until someone needs them again (a household list).
 * - `remove`: take them off the list.
 * - `keep`: leave the list as it is.
 * Partly taken items always stay needed, with the amount still missing. Not-found items stay as they are.
 */
export type FinishMode = 'noNeed' | 'remove' | 'keep'

export interface FinishPlan {
  deleteIds: string[]
  noNeedIds: string[]
  /** Partly picked items stay, with what's still missing. */
  reduce: { id: string; quantity: number }[]
}

export function finishPlan(rows: TripItem[], mode: FinishMode): FinishPlan {
  const plan: FinishPlan = { deleteIds: [], noNeedIds: [], reduce: [] }
  if (mode === 'keep') return plan
  for (const r of rows) {
    if (r.state !== 'PICKED') continue
    const left = r.pickedQty == null ? 0 : roundQty(r.item.quantity - r.pickedQty)
    if (left > 0) plan.reduce.push({ id: r.item.id, quantity: left })
    else if (mode === 'remove') plan.deleteIds.push(r.item.id)
    else plan.noNeedIds.push(r.item.id)
  }
  return plan
}

const roundQty = (q: number) => Math.round(q * 1000) / 1000

/** One bought item on a purchase receipt (the public contract other apps, e.g. Diners, read). */
export interface ReceiptItem {
  name: string
  category: Category
  quantity: number
  unit: QtyUnit
}

/** What was actually bought: picked items, with the amount taken when it was less than asked. */
export function receiptItems(rows: TripItem[]): ReceiptItem[] {
  return rows
    .filter(r => r.state === 'PICKED')
    .map(r => ({ name: r.item.name, category: r.item.category, quantity: roundQty(r.pickedQty ?? r.item.quantity), unit: r.item.unit }))
}

export function formatQuantity(q: number): string {
  if (q % 1 === 0) return String(q)
  return q.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')
}

/** Step used by the +/- buttons for a unit. */
export function stepFor(unit: QtyUnit): number {
  if (unit === 'kg' || unit === 'l') return 0.5
  if (unit === 'g' || unit === 'ml') return 100
  return 1
}

/** Parses a price typed with either '.' or ',' as decimal separator: null when empty, undefined when it isn't a price. */
export function parsePrice(text: string): number | null | undefined {
  const s = text.replace(/[\s\u200e\u200f]/g, '').replace(/^₪|₪$/, '')
  if (!s) return null
  if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s)) return Number(s.replace(/,/g, ''))
  return /^(\d+([.,]\d{0,2})?|[.,]\d{1,2})$/.test(s) ? Number(s.replace(',', '.')) : undefined
}
