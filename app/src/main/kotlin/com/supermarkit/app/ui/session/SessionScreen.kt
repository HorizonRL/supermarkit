@file:OptIn(ExperimentalMaterial3Api::class, ExperimentalFoundationApi::class)

package com.supermarkit.app.ui.session

import com.supermarkit.app.ui.common.StopwatchBadge
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.RadioButtonUnchecked
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.SearchOff
import androidx.compose.material.icons.filled.Storefront
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconToggleButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.supermarkit.app.R
import com.supermarkit.app.model.GroceryItem
import com.supermarkit.app.model.ItemState
import com.supermarkit.app.model.SessionState
import com.supermarkit.app.model.Store
import com.supermarkit.app.ui.common.CategoryHeader
import com.supermarkit.app.ui.common.EmptyState
import com.supermarkit.app.ui.common.ItemThumbnail
import com.supermarkit.app.ui.common.LocalAppContainer
import com.supermarkit.app.ui.common.amountText
import com.supermarkit.app.ui.common.categoryLabel
import kotlinx.coroutines.launch

@Composable
fun SessionScreen(listId: String, sessionId: String, onBack: () -> Unit, onFinished: () -> Unit) {
  val container = LocalAppContainer.current
  val vm: SessionViewModel = viewModel { SessionViewModel(container, listId, sessionId) }
  val ui by vm.ui.collectAsState()
  val list by vm.list.collectAsState()
  val query by vm.query.collectAsState()
  val filter by vm.categoryFilter.collectAsState()
  val stores by vm.stores.collectAsState()
  val settings by vm.settings.collectAsState()
  val scope = rememberCoroutineScope()
  val snackbar = remember { SnackbarHostState() }
  var menuOpen by remember { mutableStateOf(false) }
  var showFinish by remember { mutableStateOf(false) }
  var showStorePicker by remember { mutableStateOf(false) }
  var showCancel by remember { mutableStateOf(false) }
  var finishing by remember { mutableStateOf(false) }
  val startFirstMsg = stringResource(R.string.start_shopping_first)

  val session = ui.session
  val state = session?.state

  // Someone else cancelled the session: leave the screen for everyone following it.
  var seen by remember { mutableStateOf(false) }
  LaunchedEffect(session == null) {
    if (session != null) seen = true else if (seen && !finishing) onBack()
  }

  fun blocked() { scope.launch { snackbar.currentSnackbarData?.dismiss(); snackbar.showSnackbar(startFirstMsg) } }

  Scaffold(
    snackbarHost = { SnackbarHost(snackbar) },
    topBar = {
      TopAppBar(
        navigationIcon = { IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, stringResource(R.string.back)) } },
        title = {
          Column {
            Text(list?.let { "${it.emoji} ${it.name}" } ?: "", maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(
              session?.storeName ?: stringResource(R.string.default_order),
              style = MaterialTheme.typography.bodySmall,
              color = MaterialTheme.colorScheme.onSurfaceVariant,
              modifier = Modifier.testTag("session_store_name"),
            )
          }
        },
        actions = {
          IconToggleButton(
            checked = ui.hidePicked,
            onCheckedChange = { vm.setHidePicked(it) },
            modifier = Modifier.testTag("toggle_hide_picked"),
          ) {
            Icon(
              if (ui.hidePicked) Icons.Default.CheckCircle else Icons.Default.RadioButtonUnchecked,
              stringResource(R.string.hide_picked_items),
            )
          }
          Box {
            IconButton(onClick = { menuOpen = true }, modifier = Modifier.testTag("session_menu")) {
              Icon(Icons.Default.MoreVert, stringResource(R.string.more))
            }
            DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
              if (state != SessionState.FINISHED) {
                DropdownMenuItem(
                  text = { Text(stringResource(R.string.change_store)) },
                  leadingIcon = { Icon(Icons.Default.Storefront, null) },
                  onClick = { menuOpen = false; showStorePicker = true },
                  modifier = Modifier.testTag("change_store"),
                )
              }
              if (state == SessionState.SHOPPING) {
                DropdownMenuItem(
                  text = { Text(stringResource(R.string.back_to_prepare)) },
                  onClick = { menuOpen = false; vm.backToPrepare() },
                )
              }
              if (state != SessionState.FINISHED) {
                DropdownMenuItem(
                  text = { Text(stringResource(R.string.cancel_session)) },
                  leadingIcon = { Icon(Icons.Default.Close, null) },
                  onClick = { menuOpen = false; showCancel = true },
                  modifier = Modifier.testTag("cancel_session"),
                )
              }
            }
          }
        },
      )
    },
    bottomBar = {
      if (session != null && state != SessionState.FINISHED) {
        Surface(tonalElevation = 3.dp, shadowElevation = 8.dp) {
          Box(Modifier.navigationBarsPadding().padding(12.dp)) {
            if (state == SessionState.PREPARE) {
              Button(
                onClick = { vm.startShopping() },
                modifier = Modifier.fillMaxWidth().height(52.dp).testTag("go_shopping"),
              ) { Text(stringResource(R.string.go_shopping)) }
            } else {
              Button(
                onClick = { showFinish = true },
                modifier = Modifier.fillMaxWidth().height(52.dp).testTag("finish_shopping"),
              ) { Text(stringResource(R.string.finish_shopping)) }
            }
          }
        }
      }
    },
  ) { pad ->
    if (session == null) {
      Box(Modifier.fillMaxSize().padding(pad))
      return@Scaffold
    }
    LazyColumn(Modifier.fillMaxSize().padding(pad).testTag("session_list"), contentPadding = PaddingValues(bottom = 24.dp)) {
      item(key = "status") { StatusCard(ui, state!!, settings.showStopwatch) }
      item(key = "filters") {
        Column(Modifier.padding(horizontal = 12.dp)) {
          OutlinedTextField(
            value = query,
            onValueChange = { vm.query.value = it },
            placeholder = { Text(stringResource(R.string.search_items)) },
            leadingIcon = { Icon(Icons.Default.Search, null) },
            trailingIcon = {
              if (query.isNotEmpty()) IconButton(onClick = { vm.query.value = "" }) { Icon(Icons.Default.Close, stringResource(R.string.clear)) }
            },
            singleLine = true,
            shape = MaterialTheme.shapes.extraLarge,
            modifier = Modifier.fillMaxWidth().testTag("session_search"),
          )
          LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp), contentPadding = PaddingValues(vertical = 6.dp)) {
            items(ui.presentCategories) { c ->
              FilterChip(
                selected = c in filter,
                onClick = { vm.toggleCategory(c) },
                label = { Text("${c.emoji} ${categoryLabel(c)}") },
                modifier = Modifier.testTag("filter_${c.key}"),
              )
            }
          }
        }
      }
      if (ui.groups.isEmpty()) {
        item(key = "empty") {
          if (ui.progress.total > 0 && ui.progress.remaining == 0 && query.isEmpty() && filter.isEmpty()) {
            EmptyState("🎉", stringResource(R.string.all_done_title), stringResource(R.string.all_done_body))
          } else {
            EmptyState("🔍", stringResource(R.string.no_matches), "")
          }
        }
      }
      ui.groups.forEach { g ->
        stickyHeader(key = "h_${g.category.key}") { CategoryHeader(g.category, g.items.size) }
        items(g.items, key = { it.id }) { item ->
          SessionItemRow(
            item = item,
            itemState = session.stateOf(item.id),
            enabled = state == SessionState.SHOPPING,
            onTap = { if (!vm.tap(item)) blocked() },
            onNotFound = { if (!vm.toggleNotFound(item)) blocked() },
          )
        }
      }
      if (ui.hiddenPicked > 0) {
        item(key = "hidden") {
          TextButton(
            onClick = { vm.setHidePicked(false) },
            modifier = Modifier.fillMaxWidth().padding(8.dp).testTag("show_hidden"),
          ) { Text(stringResource(R.string.picked_hidden, ui.hiddenPicked)) }
        }
      }
    }
  }

  if (showFinish) {
    FinishDialog(
      onDismiss = { showFinish = false },
      onConfirm = { price, remove ->
        showFinish = false
        finishing = true
        scope.launch { vm.finish(price, remove); onFinished() }
      },
    )
  }
  if (showStorePicker) {
    StorePickerDialog(stores, session?.storeId, onDismiss = { showStorePicker = false }) {
      vm.changeStore(it); showStorePicker = false
    }
  }
  if (showCancel) {
    AlertDialog(
      onDismissRequest = { showCancel = false },
      title = { Text(stringResource(R.string.cancel_session)) },
      text = { Text(stringResource(R.string.cancel_session_confirm)) },
      confirmButton = {
        TextButton(
          onClick = { showCancel = false; finishing = true; scope.launch { vm.cancel(); onBack() } },
          modifier = Modifier.testTag("confirm_cancel_session"),
        ) { Text(stringResource(R.string.cancel_session), color = MaterialTheme.colorScheme.error) }
      },
      dismissButton = { TextButton(onClick = { showCancel = false }) { Text(stringResource(R.string.keep)) } },
    )
  }
}

@Composable
private fun StatusCard(ui: SessionUi, state: SessionState, showStopwatch: Boolean) {
  val p = ui.progress
  Card(
    modifier = Modifier.fillMaxWidth().padding(12.dp).testTag("session_status"),
    colors = CardDefaults.cardColors(
      containerColor = when (state) {
        SessionState.PREPARE -> MaterialTheme.colorScheme.secondaryContainer
        SessionState.SHOPPING -> MaterialTheme.colorScheme.primaryContainer
        SessionState.FINISHED -> MaterialTheme.colorScheme.surfaceContainerHigh
      }
    ),
  ) {
    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
      Row(verticalAlignment = Alignment.CenterVertically) {
        Text(
          when (state) { SessionState.PREPARE -> "📝"; SessionState.SHOPPING -> "🛍️"; SessionState.FINISHED -> "✅" },
          fontSize = 22.sp,
        )
        Spacer(Modifier.width(8.dp))
        Text(
          stringResource(
            when (state) {
              SessionState.PREPARE -> R.string.state_prepare
              SessionState.SHOPPING -> R.string.state_shopping
              SessionState.FINISHED -> R.string.state_finished
            }
          ),
          style = MaterialTheme.typography.titleMedium,
          modifier = Modifier.testTag("session_state"),
        )
        val s = ui.session
        if (showStopwatch && s != null && (s.shoppingStartedAt != null || s.shoppingElapsedMs > 0)) {
          Spacer(Modifier.weight(1f))
          StopwatchBadge(s)
        }
      }
      if (state == SessionState.PREPARE) {
        Text(stringResource(R.string.prepare_explain), style = MaterialTheme.typography.bodyMedium)
      } else {
        LinearProgressIndicator(progress = { p.fraction }, modifier = Modifier.fillMaxWidth().height(8.dp))
        Text(
          stringResource(R.string.progress_text, p.picked, p.total, p.notFound),
          style = MaterialTheme.typography.bodyMedium,
          modifier = Modifier.testTag("progress_text"),
        )
      }
      ui.session?.let {
        Text(
          stringResource(R.string.started_by, it.startedByName),
          style = MaterialTheme.typography.bodySmall,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
      }
    }
  }
}

@Composable
private fun SessionItemRow(item: GroceryItem, itemState: ItemState, enabled: Boolean, onTap: () -> Unit, onNotFound: () -> Unit) {
  val picked = itemState == ItemState.PICKED
  val notFound = itemState == ItemState.NOT_FOUND
  Row(
    Modifier
      .fillMaxWidth()
      .background(MaterialTheme.colorScheme.background)
      .clickable(onClick = onTap)
      .padding(horizontal = 12.dp, vertical = 8.dp)
      .testTag("session_item_${item.name}"),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Icon(
      when {
        picked -> Icons.Default.CheckCircle
        notFound -> Icons.Default.SearchOff
        else -> Icons.Default.RadioButtonUnchecked
      },
      contentDescription = null,
      tint = when {
        picked -> MaterialTheme.colorScheme.primary
        notFound -> MaterialTheme.colorScheme.error
        else -> MaterialTheme.colorScheme.outline.copy(alpha = if (enabled) 1f else 0.4f)
      },
      modifier = Modifier.size(28.dp).testTag("state_${item.name}_${itemState.name}"),
    )
    Spacer(Modifier.width(10.dp))
    ItemThumbnail(item.picture, item.category, size = 44.dp, modifier = Modifier.alpha(if (picked) 0.5f else 1f))
    Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
      Text(
        item.name,
        style = MaterialTheme.typography.bodyLarge,
        fontWeight = FontWeight.Medium,
        textDecoration = if (picked) TextDecoration.LineThrough else null,
        color = if (picked) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
      )
      Text(
        if (notFound) stringResource(R.string.didnt_find) else amountText(item.quantity, item.unit),
        style = MaterialTheme.typography.bodySmall,
        color = if (notFound) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
      )
    }
    IconButton(onClick = onNotFound, modifier = Modifier.testTag("notfound_${item.name}")) {
      Icon(
        Icons.Default.SearchOff,
        stringResource(R.string.didnt_find),
        tint = if (notFound) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.outline,
      )
    }
  }
}

/** Parses a price typed with either '.' or ',' as decimal separator. */
fun parsePrice(text: String): Double? =
  text.trim().replace(Regex("[^0-9.,]"), "").replace(',', '.').toDoubleOrNull()?.takeIf { it >= 0 }

@Composable
private fun FinishDialog(onDismiss: () -> Unit, onConfirm: (Double?, Boolean) -> Unit) {
  var price by remember { mutableStateOf("") }
  var removePicked by remember { mutableStateOf(false) }
  AlertDialog(
    onDismissRequest = onDismiss,
    title = { Text(stringResource(R.string.finish_shopping)) },
    text = {
      Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(stringResource(R.string.finish_explain))
        OutlinedTextField(
          value = price,
          onValueChange = { price = it },
          label = { Text(stringResource(R.string.total_price)) },
          singleLine = true,
          keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
          modifier = Modifier.fillMaxWidth().testTag("price_field"),
        )
        Row(
          Modifier.fillMaxWidth().clickable { removePicked = !removePicked }.testTag("remove_picked"),
          verticalAlignment = Alignment.CenterVertically,
        ) {
          Checkbox(checked = removePicked, onCheckedChange = { removePicked = it })
          Text(stringResource(R.string.remove_picked_from_list))
        }
      }
    },
    confirmButton = {
      Button(onClick = { onConfirm(parsePrice(price), removePicked) }, modifier = Modifier.testTag("confirm_finish")) {
        Text(stringResource(R.string.finish_and_log))
      }
    },
    dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.cancel)) } },
  )
}

@Composable
private fun StorePickerDialog(stores: List<Store>, currentId: String?, onDismiss: () -> Unit, onPick: (Store?) -> Unit) {
  AlertDialog(
    onDismissRequest = onDismiss,
    title = { Text(stringResource(R.string.change_store)) },
    text = {
      Column {
        TextButton(onClick = { onPick(null) }) {
          Text((if (currentId == null) "✓ " else "") + stringResource(R.string.no_store_default_order))
        }
        stores.forEach { s ->
          TextButton(onClick = { onPick(s) }, modifier = Modifier.testTag("pick_store_${s.name}")) {
            Text((if (currentId == s.id) "✓ " else "") + s.name)
          }
        }
      }
    },
    confirmButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.close)) } },
  )
}
