package com.supermarkit.app.domain

import com.supermarkit.app.model.TripRecord
import java.time.Instant
import java.time.YearMonth
import java.time.ZoneId

/** How far back the spending analysis looks, in whole calendar months including the current one. */
enum class SpendingPeriod(val months: Int?) { MONTHS_3(3), MONTHS_6(6), YEAR(12), ALL(null) }

data class MonthTotal(val month: YearMonth, val total: Double, val trips: Int)

/** One slice of a breakdown (a store, a list or a shopper). [fraction] is its share of the total spent. */
data class Share(val key: String, val label: String, val total: Double, val trips: Int, val fraction: Float)

data class SpendingSummary(
  val total: Double,
  /** Trips with a recorded price. */
  val paidTrips: Int,
  val avgPerTrip: Double?,
  /** Average stopwatch time of trips that have one. */
  val avgDurationMs: Long?,
)

data class MonthGroup(val month: YearMonth, val total: Double, val trips: List<TripRecord>)

/** Pure spending maths over finished trips. Only trips with a price count as payments. */
object Spending {
  fun time(t: TripRecord): Long = t.session.finishedAt ?: t.session.startedAt

  fun month(ts: Long, zone: ZoneId): YearMonth = YearMonth.from(Instant.ofEpochMilli(ts).atZone(zone))

  fun paid(trips: List<TripRecord>): List<TripRecord> = trips.filter { it.session.price != null }

  fun inPeriod(trips: List<TripRecord>, period: SpendingPeriod, now: Long, zone: ZoneId): List<TripRecord> {
    val months = period.months ?: return trips
    val first = month(now, zone).minusMonths(months - 1L)
    return trips.filter { !month(time(it), zone).isBefore(first) }
  }

  /** One entry per calendar month of the period (empty months included), oldest first, at most [maxMonths]. */
  fun monthly(trips: List<TripRecord>, period: SpendingPeriod, now: Long, zone: ZoneId, maxMonths: Int = 24): List<MonthTotal> {
    val last = month(now, zone)
    val paid = paid(trips)
    val earliestData = paid.minOfOrNull { month(time(it), zone) } ?: last
    var first = period.months?.let { last.minusMonths(it - 1L) } ?: minOf(earliestData, last)
    val cap = last.minusMonths(maxMonths - 1L)
    if (first.isBefore(cap)) first = cap
    val byMonth = paid.groupBy { month(time(it), zone) }
    return generateSequence(first) { it.plusMonths(1) }
      .takeWhile { !it.isAfter(last) }
      .map { m -> byMonth[m].orEmpty().let { ts -> MonthTotal(m, ts.sumOf { it.session.price ?: 0.0 }, ts.size) } }
      .toList()
  }

  /** Spending grouped by [keyOf] (key to label), biggest first. */
  fun breakdown(trips: List<TripRecord>, keyOf: (TripRecord) -> Pair<String, String>): List<Share> {
    val paid = paid(trips)
    val total = paid.sumOf { it.session.price ?: 0.0 }
    return paid.groupBy { keyOf(it).first }.map { (key, ts) ->
      val sum = ts.sumOf { it.session.price ?: 0.0 }
      Share(key, keyOf(ts.first()).second, sum, ts.size, if (total > 0) (sum / total).toFloat() else 0f)
    }.sortedWith(compareByDescending<Share> { it.total }.thenBy { it.label })
  }

  fun byStore(trips: List<TripRecord>) = breakdown(trips) { (it.session.storeId ?: "") to (it.session.storeName ?: "") }
  fun byList(trips: List<TripRecord>) = breakdown(trips) { it.listId to "${it.listEmoji} ${it.listName}" }
  fun byShopper(trips: List<TripRecord>) = breakdown(trips) { it.session.startedBy to it.session.startedByName }

  fun summary(trips: List<TripRecord>): SpendingSummary {
    val paid = paid(trips)
    val total = paid.sumOf { it.session.price ?: 0.0 }
    val durations = trips.map { it.session.shoppingElapsedMs }.filter { it > 0 }
    return SpendingSummary(
      total = total,
      paidTrips = paid.size,
      avgPerTrip = if (paid.isEmpty()) null else total / paid.size,
      avgDurationMs = if (durations.isEmpty()) null else durations.average().toLong(),
    )
  }

  /** Percent change of this month's spending against last month's; null when last month had none. */
  fun monthOverMonth(trips: List<TripRecord>, now: Long, zone: ZoneId): Double? {
    val thisMonth = month(now, zone)
    val paid = paid(trips)
    fun totalIn(m: YearMonth) = paid.filter { month(time(it), zone) == m }.sumOf { it.session.price ?: 0.0 }
    val previous = totalIn(thisMonth.minusMonths(1))
    if (previous <= 0.0) return null
    return (totalIn(thisMonth) - previous) / previous * 100.0
  }

  fun thisMonthTotal(trips: List<TripRecord>, now: Long, zone: ZoneId): Double =
    paid(trips).filter { month(time(it), zone) == month(now, zone) }.sumOf { it.session.price ?: 0.0 }

  /** Payments grouped by month, newest month and newest payment first. */
  fun paymentsByMonth(trips: List<TripRecord>, zone: ZoneId): List<MonthGroup> =
    paid(trips).groupBy { month(time(it), zone) }
      .map { (m, ts) -> MonthGroup(m, ts.sumOf { it.session.price ?: 0.0 }, ts.sortedByDescending(::time)) }
      .sortedByDescending { it.month }
}
