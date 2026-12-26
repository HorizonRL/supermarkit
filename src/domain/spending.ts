import type { TripRecord } from '../model'

/** How far back the analysis looks, in whole calendar months including the current one (null = all time). */
export type SpendingPeriod = 3 | 6 | 12 | null

/** A calendar month as a sortable "YYYY-MM" string, in local time. */
export type YearMonth = string

export interface MonthTotal { month: YearMonth; total: number; trips: number }
/** One slice of a breakdown (a store, a list or a shopper). [fraction] is its share of the total spent. */
export interface Share { key: string; label: string; total: number; trips: number; fraction: number }
export interface SpendingSummary {
  total: number
  /** Trips with a recorded price. */
  paidTrips: number
  avgPerTrip: number | null
  /** Average stopwatch time of trips that have one. */
  avgDurationMs: number | null
}
export interface MonthGroup { month: YearMonth; total: number; trips: TripRecord[] }

export const tripTime = (t: TripRecord) => t.session.finishedAt ?? t.session.startedAt

export function monthOf(ts: number): YearMonth {
  const d = new Date(ts)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function addMonths(m: YearMonth, delta: number): YearMonth {
  const [y, mo] = m.split('-').map(Number)
  const idx = y * 12 + (mo - 1) + delta
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`
}

const price = (t: TripRecord) => t.session.price ?? 0
const sum = (ts: TripRecord[]) => ts.reduce((a, t) => a + price(t), 0)

/** Only trips with a price count as payments. */
export const paid = (trips: TripRecord[]) => trips.filter(t => t.session.price != null)

export function inPeriod(trips: TripRecord[], period: SpendingPeriod, now: number): TripRecord[] {
  if (period == null) return trips
  const first = addMonths(monthOf(now), -(period - 1))
  return trips.filter(t => monthOf(tripTime(t)) >= first)
}

/** One entry per calendar month of the period (empty months included), oldest first, at most [maxMonths]. */
export function monthly(trips: TripRecord[], period: SpendingPeriod, now: number, maxMonths = 24): MonthTotal[] {
  const last = monthOf(now)
  const p = paid(trips)
  const earliestData = p.length ? p.map(t => monthOf(tripTime(t))).sort()[0] : last
  let first = period != null ? addMonths(last, -(period - 1)) : earliestData < last ? earliestData : last
  const cap = addMonths(last, -(maxMonths - 1))
  if (first < cap) first = cap
  const out: MonthTotal[] = []
  for (let m = first; m <= last; m = addMonths(m, 1)) {
    const ts = p.filter(t => monthOf(tripTime(t)) === m)
    out.push({ month: m, total: sum(ts), trips: ts.length })
  }
  return out
}

/** Spending grouped by [keyOf] (key and label), biggest first. */
export function breakdown(trips: TripRecord[], keyOf: (t: TripRecord) => [string, string]): Share[] {
  const p = paid(trips)
  const total = sum(p)
  const groups = new Map<string, TripRecord[]>()
  for (const t of p) {
    const k = keyOf(t)[0]
    groups.set(k, [...(groups.get(k) ?? []), t])
  }
  return [...groups.entries()]
    .map(([key, ts]) => {
      const s = sum(ts)
      return { key, label: keyOf(ts[0])[1], total: s, trips: ts.length, fraction: total > 0 ? s / total : 0 }
    })
    .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label))
}

export const byStore = (trips: TripRecord[]) => breakdown(trips, t => [t.session.storeId ?? '', t.session.storeName ?? ''])
export const byList = (trips: TripRecord[]) => breakdown(trips, t => [t.listId, `${t.listEmoji} ${t.listName}`])
export const byShopper = (trips: TripRecord[]) => breakdown(trips, t => [t.session.startedBy, t.session.startedByName])

export function summary(trips: TripRecord[]): SpendingSummary {
  const p = paid(trips)
  const total = sum(p)
  const durations = trips.map(t => t.session.shoppingElapsedMs).filter(d => d > 0)
  return {
    total,
    paidTrips: p.length,
    avgPerTrip: p.length ? total / p.length : null,
    avgDurationMs: durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null,
  }
}

/** Percent change of this month's spending against last month's; null when last month had none. */
export function monthOverMonth(trips: TripRecord[], now: number): number | null {
  const thisMonth = monthOf(now)
  const p = paid(trips)
  const totalIn = (m: YearMonth) => sum(p.filter(t => monthOf(tripTime(t)) === m))
  const previous = totalIn(addMonths(thisMonth, -1))
  if (previous <= 0) return null
  return ((totalIn(thisMonth) - previous) / previous) * 100
}

export function thisMonthTotal(trips: TripRecord[], now: number): number {
  const m = monthOf(now)
  return sum(paid(trips).filter(t => monthOf(tripTime(t)) === m))
}

/** Trips grouped by month, newest month and newest trip first. Trips without a price are in, and add nothing to the total. */
export function tripsByMonth(trips: TripRecord[]): MonthGroup[] {
  const groups = new Map<YearMonth, TripRecord[]>()
  for (const t of trips) {
    const m = monthOf(tripTime(t))
    groups.set(m, [...(groups.get(m) ?? []), t])
  }
  return [...groups.entries()]
    .map(([month, ts]) => ({ month, total: sum(ts), trips: [...ts].sort((a, b) => tripTime(b) - tripTime(a)) }))
    .sort((a, b) => (a.month < b.month ? 1 : -1))
}

/**
 * Finished trips of all lists, newest first. The parts of a multi-list trip are merged into one record,
 * labelled with all of its lists, so a combined trip counts once.
 */
export function mergeTripGroups(records: TripRecord[]): TripRecord[] {
  const out: TripRecord[] = []
  const byGroup = new Map<string, TripRecord[]>()
  for (const r of records) {
    const g = r.session.group
    if (g.length < 2) { out.push(r); continue }
    const key = g.map(p => `${p.listId}/${p.sessionId}`).join(',')
    byGroup.set(key, [...(byGroup.get(key) ?? []), r])
  }
  for (const parts of byGroup.values()) {
    const order = parts[0].session.group.map(p => p.sessionId)
    parts.sort((a, b) => order.indexOf(a.session.id) - order.indexOf(b.session.id))
    const priced = parts.find(p => p.session.price != null) ?? parts[0]
    out.push({
      session: {
        ...priced.session,
        pickedCount: parts.reduce((a, p) => a + p.session.pickedCount, 0),
        notFoundCount: parts.reduce((a, p) => a + p.session.notFoundCount, 0),
        totalCount: parts.reduce((a, p) => a + p.session.totalCount, 0),
      },
      listId: parts.map(p => p.listId).join('+'),
      listName: parts.map(p => p.listName).join(' + '),
      listEmoji: parts.map(p => p.listEmoji).join(''),
    })
  }
  return out.sort((a, b) => tripTime(b) - tripTime(a))
}
