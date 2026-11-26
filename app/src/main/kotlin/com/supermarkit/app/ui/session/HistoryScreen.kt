@file:OptIn(ExperimentalMaterial3Api::class)

package com.supermarkit.app.ui.session

import com.supermarkit.app.domain.SessionLogic
import com.supermarkit.app.model.AppSettings
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.supermarkit.app.R
import com.supermarkit.app.model.ShoppingSession
import com.supermarkit.app.ui.common.EmptyState
import com.supermarkit.app.ui.common.LocalAppContainer
import java.text.DateFormat
import java.text.NumberFormat
import java.util.Date
import java.util.Locale

fun formatPrice(value: Double, locale: Locale): String =
  NumberFormat.getNumberInstance(locale).apply { minimumFractionDigits = 2; maximumFractionDigits = 2 }.format(value)

@Composable
fun HistoryScreen(listId: String, onBack: () -> Unit) {
  val container = LocalAppContainer.current
  val vm: HistoryViewModel = viewModel { HistoryViewModel(container, listId) }
  val history by vm.history.collectAsState()
  val list by vm.list.collectAsState()
  val locale = LocalConfiguration.current.locales[0]
  val settings by container.settings.settings.collectAsState(initial = AppSettings())

  Scaffold(
    topBar = {
      TopAppBar(
        navigationIcon = { IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, stringResource(R.string.back)) } },
        title = { Text(stringResource(R.string.history_of, list?.name ?: "")) },
      )
    },
  ) { pad ->
    val h = history
    if (h == null) { Box(Modifier.fillMaxSize().padding(pad)); return@Scaffold }
    if (h.isEmpty()) {
      Box(Modifier.fillMaxSize().padding(pad), contentAlignment = Alignment.Center) {
        EmptyState("🧾", stringResource(R.string.no_history_title), stringResource(R.string.no_history_body))
      }
      return@Scaffold
    }
    LazyColumn(
      Modifier.fillMaxSize().padding(pad).testTag("history_list"),
      contentPadding = PaddingValues(16.dp),
      verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
      item {
        val total = h.sumOf { it.price ?: 0.0 }
        Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer), modifier = Modifier.fillMaxWidth()) {
          Column(Modifier.padding(16.dp)) {
            Text(stringResource(R.string.total_spent), style = MaterialTheme.typography.labelLarge)
            Text(
              formatPrice(total, locale),
              style = MaterialTheme.typography.headlineMedium,
              fontWeight = FontWeight.Bold,
              modifier = Modifier.testTag("total_spent"),
            )
            Text(pluralStringResource(R.plurals.trips_count, h.size, h.size), style = MaterialTheme.typography.bodyMedium)
          }
        }
      }
      items(h, key = { it.id }) { s -> HistoryCard(s, locale, settings.showStopwatch) }
    }
  }
}

/** One finished trip. [listLabel] is shown when trips of several lists are mixed (the Trips tab). */
@Composable
fun HistoryCard(s: ShoppingSession, locale: Locale, showStopwatch: Boolean, listLabel: String? = null) {
  Card(modifier = Modifier.fillMaxWidth().testTag("history_${s.id}")) {
    Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
      Column(Modifier.weight(1f)) {
        if (listLabel != null) {
          Text(listLabel, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
        }
        Text(
          DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT, locale).format(Date(s.finishedAt ?: s.startedAt)),
          style = MaterialTheme.typography.titleSmall,
        )
        Text(s.storeName ?: stringResource(R.string.default_order), style = MaterialTheme.typography.bodyMedium)
        Text(
          stringResource(R.string.history_counts, s.pickedCount, s.totalCount, s.notFoundCount),
          style = MaterialTheme.typography.bodySmall,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        if (showStopwatch && s.shoppingElapsedMs > 0) {
          Text(
            "⏱ " + stringResource(R.string.shopping_time) + " " + SessionLogic.formatStopwatch(s.shoppingElapsedMs),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.testTag("history_duration"),
          )
        }
        Text(
          stringResource(R.string.started_by, s.startedByName),
          style = MaterialTheme.typography.bodySmall,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
      }
      Text(
        s.price?.let { formatPrice(it, locale) } ?: "—",
        style = MaterialTheme.typography.titleLarge,
        fontWeight = FontWeight.Bold,
        color = MaterialTheme.colorScheme.primary,
        modifier = Modifier.testTag("history_price"),
      )
    }
  }
}
