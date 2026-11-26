@file:OptIn(ExperimentalMaterial3Api::class)

package com.supermarkit.app.ui.trips

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.supermarkit.app.R
import com.supermarkit.app.data.AppContainer
import com.supermarkit.app.data.observeAllTrips
import com.supermarkit.app.model.AppSettings
import com.supermarkit.app.model.TripRecord
import com.supermarkit.app.ui.common.EmptyState
import com.supermarkit.app.ui.common.LocalAppContainer
import com.supermarkit.app.ui.session.HistoryCard
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn

class TripsViewModel(c: AppContainer) : ViewModel() {
  /** null while loading. */
  val trips: StateFlow<List<TripRecord>?> = c.repo.observeAllTrips()
    .map<List<TripRecord>, List<TripRecord>?> { it }
    .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), null)
}

/** Every finished trip across all lists, newest first, with an optional filter by list. */
@Composable
fun TripsScreen(onSettings: () -> Unit) {
  val container = LocalAppContainer.current
  val vm: TripsViewModel = viewModel { TripsViewModel(container) }
  val trips by vm.trips.collectAsState()
  val settings by container.settings.settings.collectAsState(initial = AppSettings())
  val locale = LocalConfiguration.current.locales[0]
  var listFilter by rememberSaveable { mutableStateOf<String?>(null) }

  Scaffold(
    topBar = {
      TopAppBar(
        title = { Text(stringResource(R.string.trips_title)) },
        actions = {
          IconButton(onClick = onSettings) { Icon(Icons.Default.Settings, stringResource(R.string.settings)) }
        },
      )
    },
  ) { pad ->
    val all = trips
    if (all == null) { Box(Modifier.fillMaxSize().padding(pad)); return@Scaffold }
    if (all.isEmpty()) {
      Box(Modifier.fillMaxSize().padding(pad), contentAlignment = Alignment.Center) {
        EmptyState("🧾", stringResource(R.string.no_history_title), stringResource(R.string.no_history_body))
      }
      return@Scaffold
    }
    val lists = all.distinctBy { it.listId }
    val shown = all.filter { listFilter == null || it.listId == listFilter }
    LazyColumn(
      Modifier.fillMaxSize().padding(pad).testTag("trips_list"),
      contentPadding = PaddingValues(16.dp),
      verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
      if (lists.size > 1) {
        item {
          LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            item {
              FilterChip(
                selected = listFilter == null, onClick = { listFilter = null },
                label = { Text(stringResource(R.string.all_lists)) },
                modifier = Modifier.testTag("trips_filter_all"),
              )
            }
            items(lists, key = { it.listId }) { t ->
              FilterChip(
                selected = listFilter == t.listId, onClick = { listFilter = t.listId },
                label = { Text("${t.listEmoji} ${t.listName}") },
                modifier = Modifier.testTag("trips_filter_${t.listName}"),
              )
            }
          }
        }
      }
      item {
        Text(
          pluralStringResource(R.plurals.trips_count, shown.size, shown.size),
          style = MaterialTheme.typography.labelLarge,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
          modifier = Modifier.testTag("trips_count"),
        )
      }
      items(shown, key = { it.listId + "/" + it.session.id }) { t ->
        HistoryCard(t.session, locale, settings.showStopwatch, listLabel = "${t.listEmoji} ${t.listName}")
      }
    }
  }
}
