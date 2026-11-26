@file:OptIn(ExperimentalMaterial3Api::class)

package com.supermarkit.app.ui.spending

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.supermarkit.app.R
import com.supermarkit.app.data.AppContainer
import com.supermarkit.app.data.observeAllTrips
import com.supermarkit.app.domain.MonthTotal
import com.supermarkit.app.domain.SessionLogic
import com.supermarkit.app.domain.Share
import com.supermarkit.app.domain.Spending
import com.supermarkit.app.domain.SpendingPeriod
import com.supermarkit.app.model.TripRecord
import com.supermarkit.app.ui.common.EmptyState
import com.supermarkit.app.ui.common.LocalAppContainer
import com.supermarkit.app.ui.session.formatPrice
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import java.text.DateFormat
import java.time.YearMonth
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Date
import java.util.Locale
import kotlin.math.abs
import kotlin.math.roundToInt

class SpendingViewModel(private val c: AppContainer) : ViewModel() {
  /** null while loading. */
  val trips: StateFlow<List<TripRecord>?> = c.repo.observeAllTrips()
    .map<List<TripRecord>, List<TripRecord>?> { it }
    .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), null)
  val period = MutableStateFlow(SpendingPeriod.YEAR)
  fun now(): Long = c.clock()
}

private fun monthName(m: YearMonth, locale: Locale) = m.format(DateTimeFormatter.ofPattern("LLLL yyyy", locale))
private fun monthShort(m: YearMonth, locale: Locale) = m.format(DateTimeFormatter.ofPattern("LLL", locale))

/** Payments history and spending analysis across all lists. */
@Composable
fun SpendingScreen(onSettings: () -> Unit) {
  val container = LocalAppContainer.current
  val vm: SpendingViewModel = viewModel { SpendingViewModel(container) }
  val trips by vm.trips.collectAsState()
  var view by rememberSaveable { mutableIntStateOf(0) }

  Scaffold(
    topBar = {
      TopAppBar(
        title = { Text(stringResource(R.string.tab_spending)) },
        actions = {
          IconButton(onClick = onSettings) { Icon(Icons.Default.Settings, stringResource(R.string.settings)) }
        },
      )
    },
  ) { pad ->
    Column(Modifier.fillMaxSize().padding(pad)) {
      val labels = listOf(R.string.payments to "spending_payments", R.string.analysis to "spending_analysis")
      SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp)) {
        labels.forEachIndexed { i, (label, tag) ->
          SegmentedButton(
            selected = view == i,
            onClick = { view = i },
            shape = SegmentedButtonDefaults.itemShape(i, labels.size),
            modifier = Modifier.testTag(tag),
          ) { Text(stringResource(label)) }
        }
      }
      val all = trips ?: return@Column
      if (Spending.paid(all).isEmpty()) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
          EmptyState("💳", stringResource(R.string.no_payments_title), stringResource(R.string.no_payments_body))
        }
        return@Column
      }
      if (view == 0) PaymentsView(all, remember(all) { vm.now() }) else AnalysisView(all, vm)
    }
  }
}

@Composable
private fun PaymentsView(trips: List<TripRecord>, now: Long) {
  val locale = LocalConfiguration.current.locales[0]
  val zone = ZoneId.systemDefault()
  val groups = remember(trips) { Spending.paymentsByMonth(trips, zone) }
  val unpriced = trips.count { it.session.price == null }
  val dateFormat = remember(locale) { DateFormat.getDateInstance(DateFormat.MEDIUM, locale) }
  val noStore = stringResource(R.string.no_store_default_order)

  LazyColumn(
    Modifier.fillMaxSize().testTag("payments_list"),
    contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 24.dp),
    verticalArrangement = Arrangement.spacedBy(8.dp),
  ) {
    item {
      Card(
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer),
        modifier = Modifier.fillMaxWidth(),
      ) {
        Row(Modifier.padding(16.dp)) {
          Column(Modifier.weight(1f)) {
            Text(stringResource(R.string.this_month), style = MaterialTheme.typography.labelLarge)
            Text(
              formatPrice(Spending.thisMonthTotal(trips, now, zone), locale),
              style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold,
              modifier = Modifier.testTag("payments_this_month"),
            )
          }
          Column(Modifier.weight(1f), horizontalAlignment = Alignment.End) {
            Text(stringResource(R.string.all_time), style = MaterialTheme.typography.labelLarge)
            Text(
              formatPrice(groups.sumOf { it.total }, locale),
              style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold,
              modifier = Modifier.testTag("payments_all_time"),
            )
          }
        }
      }
    }
    if (unpriced > 0) {
      item {
        Text(
          pluralStringResource(R.plurals.unpriced_trips, unpriced, unpriced),
          style = MaterialTheme.typography.bodySmall,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
      }
    }
    groups.forEach { g ->
      item(key = "month_${g.month}") {
        Row(Modifier.fillMaxWidth().padding(top = 12.dp, bottom = 2.dp), verticalAlignment = Alignment.CenterVertically) {
          Text(monthName(g.month, locale), style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
          Text(
            formatPrice(g.total, locale),
            style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold,
            modifier = Modifier.testTag("month_total_${g.month}"),
          )
        }
      }
      items(g.trips, key = { "pay_${it.listId}/${it.session.id}" }) { t ->
        Card(
          colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow),
          modifier = Modifier.fillMaxWidth(),
        ) {
          Row(Modifier.padding(horizontal = 16.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
              Text(dateFormat.format(Date(Spending.time(t))), style = MaterialTheme.typography.titleSmall)
              Text(
                "${t.listEmoji} ${t.listName} · ${t.session.storeName ?: noStore}",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1, overflow = TextOverflow.Ellipsis,
              )
            }
            Text(
              formatPrice(t.session.price ?: 0.0, locale),
              style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold,
              modifier = Modifier.testTag("payment_${t.session.id}"),
            )
          }
        }
      }
    }
  }
}

@Composable
private fun AnalysisView(all: List<TripRecord>, vm: SpendingViewModel) {
  val locale = LocalConfiguration.current.locales[0]
  val zone = ZoneId.systemDefault()
  val period by vm.period.collectAsState()
  val now = remember(all) { vm.now() }
  val trips = remember(all, period, now) { Spending.inPeriod(all, period, now, zone) }
  val summary = remember(trips) { Spending.summary(trips) }
  val months = remember(all, period, now) { Spending.monthly(all, period, now, zone) }
  val change = remember(all, now) { Spending.monthOverMonth(all, now, zone) }
  val noStore = stringResource(R.string.no_store_default_order)

  LazyColumn(
    Modifier.fillMaxSize().testTag("analysis"),
    contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 24.dp),
    verticalArrangement = Arrangement.spacedBy(12.dp),
  ) {
    item {
      val periods = listOf(
        SpendingPeriod.MONTHS_3 to R.string.period_3m, SpendingPeriod.MONTHS_6 to R.string.period_6m,
        SpendingPeriod.YEAR to R.string.period_12m, SpendingPeriod.ALL to R.string.period_all,
      )
      LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        items(periods) { (p, label) ->
          FilterChip(
            selected = p == period, onClick = { vm.period.value = p },
            label = { Text(stringResource(label)) },
            modifier = Modifier.testTag("period_${p.name}"),
          )
        }
      }
    }
    if (summary.paidTrips == 0) {
      item {
        Text(
          stringResource(R.string.no_trips_in_period),
          style = MaterialTheme.typography.bodyLarge,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
          modifier = Modifier.padding(vertical = 24.dp).testTag("analysis_empty"),
        )
      }
      return@LazyColumn
    }
    item {
      Card(
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer),
        modifier = Modifier.fillMaxWidth(),
      ) {
        Column(Modifier.padding(16.dp)) {
          Text(stringResource(R.string.total_spent), style = MaterialTheme.typography.labelLarge)
          Text(
            formatPrice(summary.total, locale),
            style = MaterialTheme.typography.displaySmall, fontWeight = FontWeight.Bold,
            modifier = Modifier.testTag("analysis_total"),
          )
          if (change != null) {
            val arrow = if (change >= 0) "▲" else "▼"
            Text(
              stringResource(R.string.vs_last_month, "$arrow ${abs(change).roundToInt()}%"),
              style = MaterialTheme.typography.bodyMedium,
              modifier = Modifier.testTag("analysis_change"),
            )
          }
        }
      }
    }
    item {
      Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        StatTile(stringResource(R.string.paid_trips), summary.paidTrips.toString(), "analysis_trips", Modifier.weight(1f))
        StatTile(
          stringResource(R.string.avg_per_trip), summary.avgPerTrip?.let { formatPrice(it, locale) } ?: "—",
          "analysis_avg", Modifier.weight(1f),
        )
      }
    }
    summary.avgDurationMs?.let { ms ->
      item {
        StatTile(stringResource(R.string.avg_shopping_time), "⏱ " + SessionLogic.formatStopwatch(ms), "analysis_time", Modifier.fillMaxWidth())
      }
    }
    item {
      ChartCard(stringResource(R.string.spending_by_month)) { MonthlyBars(months, locale) }
    }
    val stores = Spending.byStore(trips)
    item {
      ChartCard(stringResource(R.string.by_store)) {
        stores.forEach { ShareRow(it.copy(label = it.label.ifEmpty { noStore }), locale, "share_store_${it.label.ifEmpty { "none" }}") }
      }
    }
    val lists = Spending.byList(trips)
    if (lists.size > 1) {
      item { ChartCard(stringResource(R.string.by_list)) { lists.forEach { ShareRow(it, locale, "share_list_${it.key}") } } }
    }
    val shoppers = Spending.byShopper(trips)
    if (shoppers.size > 1) {
      item { ChartCard(stringResource(R.string.by_shopper)) { shoppers.forEach { ShareRow(it, locale, "share_shopper_${it.label}") } } }
    }
  }
}

@Composable
private fun StatTile(label: String, value: String, tag: String, modifier: Modifier = Modifier) {
  Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow), modifier = modifier) {
    Column(Modifier.padding(14.dp)) {
      Text(label, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
      Text(value, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, modifier = Modifier.testTag(tag))
    }
  }
}

@Composable
private fun ChartCard(title: String, content: @Composable () -> Unit) {
  Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow), modifier = Modifier.fillMaxWidth()) {
    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
      Text(title, style = MaterialTheme.typography.titleMedium)
      content()
    }
  }
}

/**
 * One bar per month in the app's primary color. Tapping a bar shows its month, amount and trip count above the chart
 * (the latest month is shown until then). Each bar also carries that text for screen readers.
 */
@Composable
private fun MonthlyBars(months: List<MonthTotal>, locale: Locale) {
  var selected by remember(months) { mutableStateOf(months.lastOrNull()?.month) }
  val max = months.maxOfOrNull { it.total }?.takeIf { it > 0 } ?: 1.0
  val primary = MaterialTheme.colorScheme.primary
  val muted = MaterialTheme.colorScheme.onSurfaceVariant
  val labelEvery = when { months.size <= 6 -> 1; months.size <= 12 -> 2; else -> 3 }

  months.firstOrNull { it.month == selected }?.let { m ->
    Row(verticalAlignment = Alignment.Bottom, modifier = Modifier.semantics(mergeDescendants = true) {}.testTag("bar_detail")) {
      Text(monthName(m.month, locale), style = MaterialTheme.typography.labelLarge, modifier = Modifier.weight(1f))
      Column(horizontalAlignment = Alignment.End) {
        Text(formatPrice(m.total, locale), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
        Text(pluralStringResource(R.plurals.trips_count, m.trips, m.trips), style = MaterialTheme.typography.bodySmall, color = muted)
      }
    }
  }
  Column {
    Text(formatPrice(max, locale), style = MaterialTheme.typography.labelSmall, color = muted)
    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.5f))
    Row(
      Modifier.fillMaxWidth().height(140.dp).testTag("chart_monthly"),
      verticalAlignment = Alignment.Bottom,
      horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) {
      months.forEach { m ->
        val isSelected = m.month == selected
        val description = "${monthName(m.month, locale)}: ${formatPrice(m.total, locale)}"
        Box(
          Modifier.weight(1f).fillMaxHeight()
            .clickable { selected = m.month }
            .semantics { contentDescription = description }
            .testTag("bar_${m.month}"),
          contentAlignment = Alignment.BottomCenter,
        ) {
          if (m.total > 0) {
            Box(
              Modifier.fillMaxWidth(if (months.size > 12) 0.8f else 0.6f)
                .fillMaxHeight((m.total / max).toFloat().coerceAtLeast(0.02f))
                .clip(RoundedCornerShape(topStart = 4.dp, topEnd = 4.dp))
                .background(if (isSelected) primary else primary.copy(alpha = 0.45f)),
            )
          }
        }
      }
    }
    HorizontalDivider(color = MaterialTheme.colorScheme.outline)
    Row(Modifier.fillMaxWidth().padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
      months.forEachIndexed { i, m ->
        // Label from the newest month backwards so the current month is always named.
        val show = (months.lastIndex - i) % labelEvery == 0
        Text(
          if (show) monthShort(m.month, locale) else "",
          style = MaterialTheme.typography.labelSmall, color = muted, maxLines = 1, softWrap = false,
          modifier = Modifier.weight(1f), textAlign = androidx.compose.ui.text.style.TextAlign.Center,
        )
      }
    }
  }
}

/** A labeled share bar: name and amount, a track filled to its share of the total, and its trip count. */
@Composable
private fun ShareRow(share: Share, locale: Locale, tag: String) {
  Column(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}.testTag(tag)) {
    Row(verticalAlignment = Alignment.CenterVertically) {
      Text(share.label, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
      Text(formatPrice(share.total, locale), style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Bold)
    }
    Spacer(Modifier.height(4.dp))
    Row(verticalAlignment = Alignment.CenterVertically) {
      Box(
        Modifier.weight(1f).height(8.dp).clip(RoundedCornerShape(4.dp))
          .background(MaterialTheme.colorScheme.surfaceVariant),
      ) {
        Box(
          Modifier.fillMaxWidth(share.fraction.coerceIn(0.01f, 1f)).fillMaxHeight()
            .clip(RoundedCornerShape(4.dp)).background(MaterialTheme.colorScheme.primary),
        )
      }
      Text(
        "${(share.fraction * 100).roundToInt()}%",
        style = MaterialTheme.typography.labelMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.width(48.dp), textAlign = androidx.compose.ui.text.style.TextAlign.End,
      )
    }
    Text(
      pluralStringResource(R.plurals.trips_count, share.trips, share.trips),
      style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
  }
}
