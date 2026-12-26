import { describe, expect, it } from 'vitest'
import {
  byList, byShopper, byStore, inPeriod, mergeTripGroups, monthly, monthOverMonth, summary, thisMonthTotal, tripsByMonth,
} from '../../src/domain/spending'
import type { TripRecord } from '../../src/model'
import { at, trip } from './fixtures'

const now = at(2026, 3, 15)
const trips = [
  trip(at(2026, 3, 10), 100, { store: 'A', elapsed: 20 * 60_000 }),
  trip(at(2026, 3, 2), 50, { list: 'L2', by: 'u2', elapsed: 40 * 60_000 }),
  trip(at(2026, 2, 20), 80, { store: 'A' }),
  trip(at(2025, 12, 5), 30, { store: 'B' }),
  trip(at(2025, 1, 1), 999), // more than a year ago
  trip(at(2026, 3, 1), null), // no price
]
const paidCount = (t: TripRecord[]) => t.filter(x => x.session.price != null).length

describe('spending', () => {
  it('counts whole calendar months', () => {
    expect(paidCount(inPeriod(trips, 3, now))).toBe(3)
    expect(paidCount(inPeriod(trips, 6, now))).toBe(4)
    expect(paidCount(inPeriod(trips, 12, now))).toBe(4)
    expect(inPeriod(trips, null, now)).toHaveLength(6)
  })
  it('includes empty months in monthly totals', () => {
    const m = monthly(trips, 6, now)
    expect(m).toHaveLength(6)
    expect(m[0].month).toBe('2025-10')
    expect(m.map(x => x.total)).toEqual([0, 0, 30, 0, 80, 150])
    expect(m.at(-1)!.trips).toBe(2)
  })
  it('starts "all time" at the first payment, capped', () => {
    const all = monthly(trips, null, now)
    expect(all[0].month).toBe('2025-01')
    expect(all).toHaveLength(15)
    expect(monthly(trips, null, now, 4)[0].month).toBe('2025-12')
    expect(monthly([], null, now).map(m => m.month)).toEqual(['2026-03'])
  })
  it('ignores unpriced trips in totals but averages their time', () => {
    const s = summary(inPeriod(trips, 12, now))
    expect(s.total).toBe(260)
    expect(s.paidTrips).toBe(4)
    expect(s.avgPerTrip).toBe(65)
    expect(s.avgDurationMs).toBe(30 * 60_000)
    expect(summary([trip(now, null)]).avgPerTrip).toBeNull()
  })
  it('splits the total in breakdowns', () => {
    const year = inPeriod(trips, 12, now)
    const stores = byStore(year)
    expect(stores.map(s => s.key)).toEqual(['A', '', 'B'])
    expect(stores[0]).toMatchObject({ total: 180, trips: 2, label: 'Store A' })
    expect(stores[0].fraction).toBeCloseTo(180 / 260)
    expect(stores.reduce((a, s) => a + s.fraction, 0)).toBeCloseTo(1)
    expect(byList(year).map(s => s.key)).toEqual(['L1', 'L2'])
    expect(byShopper(year).map(s => s.label)).toEqual(['Name u1', 'Name u2'])
  })
  it('compares this month with the last', () => {
    expect(monthOverMonth(trips, now)).toBeCloseTo(87.5)
    expect(monthOverMonth(trips, at(2025, 12, 20))).toBeNull()
    expect(thisMonthTotal(trips, now)).toBe(150)
  })
  it('groups trips by month, newest first, unpriced ones too', () => {
    const g = tripsByMonth(trips)
    expect(g.map(x => x.month)).toEqual(['2026-03', '2026-02', '2025-12', '2025-01'])
    expect(g[0].total).toBe(150)
    expect(g[0].trips.map(t => t.session.price)).toEqual([100, 50, null])
  })
  it('counts a multi-list trip once', () => {
    const group = [{ listId: 'L1', sessionId: 'g1' }, { listId: 'L2', sessionId: 'g2' }]
    const merged = mergeTripGroups([
      trip(now, 120, { id: 'g1', list: 'L1', group }),
      trip(now, null, { id: 'g2', list: 'L2', group }),
      trip(now - 1000, 10),
    ])
    expect(merged).toHaveLength(2)
    expect(merged[0]).toMatchObject({ listId: 'L1+L2', listName: 'List L1 + List L2' })
    expect(merged[0].session.price).toBe(120)
    expect(summary(merged).total).toBe(130)
  })
})
