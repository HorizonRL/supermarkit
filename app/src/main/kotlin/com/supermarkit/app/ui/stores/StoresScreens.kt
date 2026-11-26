@file:OptIn(ExperimentalMaterial3Api::class)

package com.supermarkit.app.ui.stores

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.supermarkit.app.R
import com.supermarkit.app.data.AppContainer
import com.supermarkit.app.data.observeAllTrips
import com.supermarkit.app.domain.Share
import com.supermarkit.app.domain.Spending
import com.supermarkit.app.model.Category
import com.supermarkit.app.ui.session.formatPrice
import androidx.compose.material.icons.filled.Settings
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.pluralStringResource
import com.supermarkit.app.model.Store
import com.supermarkit.app.ui.common.EmptyState
import com.supermarkit.app.ui.common.LocalAppContainer
import com.supermarkit.app.ui.common.categoryLabel
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

class StoresViewModel(private val c: AppContainer) : ViewModel() {
  val stores: StateFlow<List<Store>?> = c.repo.observeStores()
    .map<List<Store>, List<Store>?> { it }
    .stateIn(viewModelScope, SharingStarted.Eagerly, null)

  /** Paid trips and amount spent per store id, from the finished trips of all lists. */
  val statsByStore: StateFlow<Map<String, Share>> = c.repo.observeAllTrips()
    .map { trips -> Spending.byStore(trips).associateBy { it.key } }
    .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyMap())

  suspend fun save(store: Store) = c.repo.saveStore(store)
  suspend fun delete(id: String) = c.repo.deleteStore(id)
}

/** Moves an element of [order] one step up (-1) or down (+1). */
fun moveInOrder(order: List<String>, index: Int, delta: Int): List<String> {
  val target = index + delta
  if (index !in order.indices || target !in order.indices) return order
  return order.toMutableList().apply { add(target, removeAt(index)) }
}

/** Ensures a stored order covers every category (new categories get appended). */
fun completeOrder(order: List<String>): List<String> =
  order.filter { k -> Category.entries.any { it.key == k } }.distinct() +
    Category.defaultOrder.filter { it !in order }

@Composable
fun StoresScreen(
  onBack: (() -> Unit)?,
  onEdit: (String) -> Unit,
  onNew: () -> Unit,
  onSettings: (() -> Unit)? = null,
) {
  val container = LocalAppContainer.current
  val vm: StoresViewModel = viewModel { StoresViewModel(container) }
  val stores by vm.stores.collectAsState()
  val stats by vm.statsByStore.collectAsState()
  val locale = LocalConfiguration.current.locales[0]
  Scaffold(
    topBar = {
      TopAppBar(
        navigationIcon = {
          if (onBack != null) IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, stringResource(R.string.back)) }
        },
        title = { Text(stringResource(R.string.stores)) },
        actions = {
          if (onSettings != null) IconButton(onClick = onSettings) { Icon(Icons.Default.Settings, stringResource(R.string.settings)) }
        },
      )
    },
    floatingActionButton = {
      ExtendedFloatingActionButton(
        onClick = onNew,
        icon = { Icon(Icons.Default.Add, null) },
        text = { Text(stringResource(R.string.new_store)) },
        modifier = Modifier.testTag("new_store_fab"),
      )
    },
  ) { pad ->
    val s = stores ?: return@Scaffold
    if (s.isEmpty()) {
      Box(Modifier.fillMaxSize().padding(pad), contentAlignment = Alignment.Center) {
        EmptyState("🏪", stringResource(R.string.no_stores_title), stringResource(R.string.no_stores_body))
      }
      return@Scaffold
    }
    LazyColumn(
      Modifier.fillMaxSize().padding(pad),
      contentPadding = PaddingValues(16.dp),
      verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
      items(s, key = { it.id }) { store ->
        Card(onClick = { onEdit(store.id) }, modifier = Modifier.fillMaxWidth().testTag("store_${store.name}")) {
          Column(Modifier.padding(16.dp)) {
            Text(store.name, style = MaterialTheme.typography.titleMedium)
            Text(
              completeOrder(store.categoryOrder).joinToString("  ") { Category.fromKey(it).emoji },
              maxLines = 1, overflow = TextOverflow.Ellipsis,
            )
            val st = stats[store.id]
            Text(
              if (st == null) stringResource(R.string.store_no_trips)
              else pluralStringResource(R.plurals.trips_count, st.trips, st.trips) + " · " +
                stringResource(R.string.store_spent, formatPrice(st.total, locale)),
              style = MaterialTheme.typography.bodySmall,
              color = MaterialTheme.colorScheme.onSurfaceVariant,
              modifier = Modifier.padding(top = 4.dp).testTag("store_stats_${store.name}"),
            )
          }
        }
      }
    }
  }
}

@Composable
fun StoreEditorScreen(storeId: String, onDone: () -> Unit) {
  val container = LocalAppContainer.current
  val vm: StoresViewModel = viewModel { StoresViewModel(container) }
  val stores by vm.stores.collectAsState()
  val scope = rememberCoroutineScope()
  var name by remember { mutableStateOf("") }
  var order by remember { mutableStateOf(Category.defaultOrder) }
  var loaded by remember { mutableStateOf(storeId.isEmpty()) }

  LaunchedEffect(stores) {
    if (!loaded) stores?.firstOrNull { it.id == storeId }?.let {
      name = it.name; order = completeOrder(it.categoryOrder); loaded = true
    }
  }

  Scaffold(
    topBar = {
      TopAppBar(
        navigationIcon = { IconButton(onClick = onDone) { Icon(Icons.AutoMirrored.Filled.ArrowBack, stringResource(R.string.back)) } },
        title = { Text(stringResource(if (storeId.isEmpty()) R.string.new_store else R.string.edit_store)) },
        actions = {
          if (storeId.isNotEmpty()) {
            IconButton(onClick = { scope.launch { vm.delete(storeId); onDone() } }, modifier = Modifier.testTag("delete_store")) {
              Icon(Icons.Default.Delete, stringResource(R.string.delete))
            }
          }
        },
      )
    },
    bottomBar = {
      Button(
        onClick = { scope.launch { vm.save(Store(storeId, name.trim(), order)); onDone() } },
        enabled = name.isNotBlank(),
        modifier = Modifier.fillMaxWidth().padding(16.dp).testTag("save_store"),
      ) { Text(stringResource(R.string.save)) }
    },
  ) { pad ->
    LazyColumn(Modifier.fillMaxSize().padding(pad), contentPadding = PaddingValues(horizontal = 16.dp)) {
      item {
        OutlinedTextField(
          value = name,
          onValueChange = { name = it },
          label = { Text(stringResource(R.string.store_name)) },
          singleLine = true,
          modifier = Modifier.fillMaxWidth().testTag("store_name_field"),
        )
        Text(
          stringResource(R.string.store_order_explain),
          style = MaterialTheme.typography.bodyMedium,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
          modifier = Modifier.padding(vertical = 12.dp),
        )
      }
      itemsIndexed(order, key = { _, k -> k }) { index, key ->
        val c = Category.fromKey(key)
        Row(
          Modifier.fillMaxWidth().padding(vertical = 2.dp).testTag("order_row_${c.key}"),
          verticalAlignment = Alignment.CenterVertically,
        ) {
          Text("${index + 1}.", modifier = Modifier.width(32.dp), style = MaterialTheme.typography.labelLarge)
          Text("${c.emoji}  ${categoryLabel(c)}", modifier = Modifier.weight(1f))
          IconButton(onClick = { order = moveInOrder(order, index, -1) }, enabled = index > 0, modifier = Modifier.testTag("up_${c.key}")) {
            Icon(Icons.Default.KeyboardArrowUp, stringResource(R.string.move_up))
          }
          IconButton(
            onClick = { order = moveInOrder(order, index, +1) },
            enabled = index < order.lastIndex,
            modifier = Modifier.testTag("down_${c.key}"),
          ) { Icon(Icons.Default.KeyboardArrowDown, stringResource(R.string.move_down)) }
        }
      }
    }
  }
}
