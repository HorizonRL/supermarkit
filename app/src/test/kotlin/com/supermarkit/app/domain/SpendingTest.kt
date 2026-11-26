package com.supermarkit.app.domain

import com.supermarkit.app.model.SessionState
import com.supermarkit.app.model.ShoppingSession
import com.supermarkit.app.model.TripRecord
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.LocalDateTime
import java.time.YearMonth
import java.time.ZoneOffset

class SpendingTest {
  private val zone = ZoneOffset.UTC
  private fun at(y: Int, m: Int, d: Int) = LocalDateTime.of(y, m, d, 12, 0).toInstant(zone).toEpochMilli()
  private val now = at(2026, 3, 15)

  private var n = 0
  private fun trip(
    ts: Long, price: Double?, list: String = "L1", store: String? = null, by: String = "u1", elapsed: Long = 0,
  ) = TripRecord(
    ShoppingSession(
      id = "s${n++}", listId = list, state = SessionState.FINISHED, finishedAt = ts, startedAt = ts - 1000,
      price = price, storeId = store, storeName = store?.let { "Store $it" }, startedBy = by, startedByName = "Name $by",
      shoppingElapsedMs = elapsed,
    ),
    list, "List $list", "🛒",
  )

  private val trips = listOf(
    trip(at(2026, 3, 10), 100.0, store = "A", elapsed = 20 * 60_000),
    trip(at(2026, 3, 2), 50.0, list = "L2", by = "u2", elapsed = 40 * 60_000),
    trip(at(2026, 2, 20), 80.0, store = "A"),
    trip(at(2025, 12, 5), 30.0, store = "B"),
    trip(at(2025, 1, 1), 999.0), // more than a year ago
    trip(at(2026, 3, 1), null), // no price
  )

  @Test fun periodsCountWholeCalendarMonths() {
    assertEquals(3, Spending.inPeriod(trips, SpendingPeriod.MONTHS_3, now, zone).count { it.session.price != null })
    assertEquals(4, Spending.inPeriod(trips, SpendingPeriod.MONTHS_6, now, zone).count { it.session.price != null })
    assertEquals(4, Spending.inPeriod(trips, SpendingPeriod.YEAR, now, zone).count { it.session.price != null })
    assertEquals(6, Spending.inPeriod(trips, SpendingPeriod.ALL, now, zone).size)
  }

  @Test fun monthlyTotalsIncludeEmptyMonths() {
    val m = Spending.monthly(trips, SpendingPeriod.MONTHS_6, now, zone)
    assertEquals(6, m.size)
    assertEquals(YearMonth.of(2025, 10), m.first().month)
    assertEquals(listOf(0.0, 0.0, 30.0, 0.0, 80.0, 150.0), m.map { it.total })
    assertEquals(2, m.last().trips)
  }

  @Test fun allTimeStartsAtTheFirstPaymentAndIsCapped() {
    val all = Spending.monthly(trips, SpendingPeriod.ALL, now, zone)
    assertEquals(YearMonth.of(2025, 1), all.first().month)
    assertEquals(15, all.size)
    val capped = Spending.monthly(trips, SpendingPeriod.ALL, now, zone, maxMonths = 4)
    assertEquals(YearMonth.of(2025, 12), capped.first().month)
    assertEquals(listOf(YearMonth.of(2026, 3)), Spending.monthly(emptyList(), SpendingPeriod.ALL, now, zone).map { it.month })
  }

  @Test fun summaryIgnoresUnpricedTripsButAveragesTheirTime() {
    val s = Spending.summary(Spending.inPeriod(trips, SpendingPeriod.YEAR, now, zone))
    assertEquals(260.0, s.total, 1e-9)
    assertEquals(4, s.paidTrips)
    assertEquals(65.0, s.avgPerTrip!!, 1e-9)
    assertEquals(30 * 60_000L, s.avgDurationMs)
    assertNull(Spending.summary(listOf(trip(now, null))).avgPerTrip)
  }

  @Test fun breakdownsShareTheTotal() {
    val year = Spending.inPeriod(trips, SpendingPeriod.YEAR, now, zone)
    val stores = Spending.byStore(year)
    assertEquals(listOf("A", "", "B"), stores.map { it.key })
    assertEquals(180.0, stores[0].total, 1e-9)
    assertEquals(2, stores[0].trips)
    assertEquals(180f / 260f, stores[0].fraction, 1e-6f)
    assertEquals("Store A", stores[0].label)
    assertEquals(1f, stores.sumOf { it.fraction.toDouble() }.toFloat(), 1e-5f)
    assertEquals(listOf("L1", "L2"), Spending.byList(year).map { it.key })
    assertEquals(listOf("Name u1", "Name u2"), Spending.byShopper(year).map { it.label })
  }

  @Test fun monthOverMonthChange() {
    // March 150 vs February 80.
    assertEquals(87.5, Spending.monthOverMonth(trips, now, zone)!!, 1e-9)
    assertNull(Spending.monthOverMonth(trips, at(2025, 12, 20), zone)) // November had nothing
    assertEquals(150.0, Spending.thisMonthTotal(trips, now, zone), 1e-9)
  }

  @Test fun paymentsAreGroupedByMonthNewestFirst() {
    val g = Spending.paymentsByMonth(trips, zone)
    assertEquals(listOf(YearMonth.of(2026, 3), YearMonth.of(2026, 2), YearMonth.of(2025, 12), YearMonth.of(2025, 1)), g.map { it.month })
    assertEquals(150.0, g[0].total, 1e-9)
    assertEquals(listOf(100.0, 50.0), g[0].trips.map { it.session.price })
  }
}
