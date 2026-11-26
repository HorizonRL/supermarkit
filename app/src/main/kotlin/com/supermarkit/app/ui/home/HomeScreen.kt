@file:OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)

package com.supermarkit.app.ui.home

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.Badge
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SuggestionChip
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.rememberModalBottomSheetState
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
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringArrayResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.supermarkit.app.R
import com.supermarkit.app.data.AppContainer
import com.supermarkit.app.model.ShoppingList
import com.supermarkit.app.ui.common.Avatar
import com.supermarkit.app.ui.common.EmptyState
import com.supermarkit.app.ui.common.LocalAppContainer
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

class HomeViewModel(private val c: AppContainer) : ViewModel() {
  /** null while loading. */
  val lists: StateFlow<List<ShoppingList>?> = c.repo.observeLists()
    .map<List<ShoppingList>, List<ShoppingList>?> { it }
    .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), null)

  suspend fun create(name: String, emoji: String): String = c.repo.createList(name, emoji)
}

val ListEmojis = listOf("🛒", "🥦", "🍎", "🎉", "🍖", "🏠", "🍼", "🐾", "💊", "🧺", "🍷", "☕")

@Composable
fun HomeScreen(
  onOpenList: (String) -> Unit,
  onOpenSession: (String, String) -> Unit,
  onSettings: () -> Unit,
) {
  val container = LocalAppContainer.current
  val vm: HomeViewModel = viewModel { HomeViewModel(container) }
  val lists by vm.lists.collectAsState()
  var showCreate by remember { mutableStateOf(false) }
  val scope = rememberCoroutineScope()

  Scaffold(
    topBar = {
      TopAppBar(
        title = { Text(stringResource(R.string.my_lists)) },
        actions = {
          IconButton(onClick = onSettings, modifier = Modifier.testTag("settings_button")) {
            Icon(Icons.Default.Settings, stringResource(R.string.settings))
          }
        },
      )
    },
    floatingActionButton = {
      if (!lists.isNullOrEmpty()) {
        ExtendedFloatingActionButton(
          onClick = { showCreate = true },
          icon = { Icon(Icons.Default.Add, null) },
          text = { Text(stringResource(R.string.new_list)) },
          modifier = Modifier.testTag("new_list_fab"),
        )
      }
    },
  ) { pad ->
    val current = lists
    when {
      current == null -> Box(Modifier.fillMaxSize().padding(pad))
      current.isEmpty() -> Box(Modifier.fillMaxSize().padding(pad), contentAlignment = Alignment.Center) {
        EmptyState("🛒", stringResource(R.string.no_lists_title), stringResource(R.string.no_lists_body)) {
          Button(onClick = { showCreate = true }, modifier = Modifier.testTag("create_first_list")) {
            Icon(Icons.Default.Add, null)
            Text(stringResource(R.string.create_first_list), Modifier.padding(start = 8.dp))
          }
        }
      }
      else -> LazyColumn(
        Modifier.fillMaxSize().padding(pad),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 96.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
      ) {
        items(current, key = { it.id }) { list ->
          ListCard(
            list,
            onClick = { onOpenList(list.id) },
            onSessionClick = { list.activeSessionId?.let { onOpenSession(list.id, it) } },
          )
        }
      }
    }
  }

  if (showCreate) {
    NewListSheet(
      onDismiss = { showCreate = false },
      onCreate = { name, emoji ->
        scope.launch {
          val id = vm.create(name, emoji)
          showCreate = false
          onOpenList(id)
        }
      },
    )
  }
}

@Composable
private fun ListCard(list: ShoppingList, onClick: () -> Unit, onSessionClick: () -> Unit) {
  Card(
    onClick = onClick,
    modifier = Modifier.fillMaxWidth().testTag("list_card_${list.name}"),
    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow),
  ) {
    Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
      Surface(shape = CircleShape, color = MaterialTheme.colorScheme.primaryContainer, modifier = Modifier.size(52.dp)) {
        Box(contentAlignment = Alignment.Center) { Text(list.emoji, fontSize = 26.sp) }
      }
      Column(Modifier.weight(1f).padding(horizontal = 14.dp)) {
        Text(list.name, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text(
          pluralStringResource(R.plurals.items_count, list.itemCount, list.itemCount),
          style = MaterialTheme.typography.bodyMedium,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        if (list.activeSessionId != null) {
          Spacer(Modifier.height(6.dp))
          Surface(
            onClick = onSessionClick,
            shape = MaterialTheme.shapes.small,
            color = MaterialTheme.colorScheme.tertiaryContainer,
            modifier = Modifier.testTag("shopping_now_${list.name}"),
          ) {
            Text(
              "🛍️ " + stringResource(R.string.shopping_now),
              style = MaterialTheme.typography.labelMedium,
              color = MaterialTheme.colorScheme.onTertiaryContainer,
              modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
            )
          }
        }
      }
      if (list.memberEmails.size > 1) {
        Row(horizontalArrangement = Arrangement.spacedBy((-8).dp)) {
          list.memberEmails.take(3).forEach { e -> Avatar(list.memberNames[e] ?: e) }
        }
        if (list.memberEmails.size > 3) Badge { Text("+${list.memberEmails.size - 3}") }
      }
    }
  }
}

@Composable
fun NewListSheet(onDismiss: () -> Unit, onCreate: (String, String) -> Unit) {
  val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
  val suggestions = stringArrayResource(R.array.list_name_suggestions)
  val defaultName = stringResource(R.string.default_list_name)
  var name by remember { mutableStateOf("") }
  var emoji by remember { mutableStateOf(ListEmojis.first()) }
  val focus = remember { FocusRequester() }
  LaunchedEffect(Unit) { runCatching { focus.requestFocus() } }
  val submit = { onCreate(name.trim().ifEmpty { defaultName }, emoji) }

  ModalBottomSheet(onDismissRequest = onDismiss, sheetState = sheetState) {
    Column(
      Modifier.fillMaxWidth().padding(horizontal = 20.dp).navigationBarsPadding().imePadding(),
      verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
      Text(stringResource(R.string.new_list), style = MaterialTheme.typography.titleLarge)
      OutlinedTextField(
        value = name,
        onValueChange = { name = it },
        placeholder = { Text(defaultName) },
        leadingIcon = { Text(emoji, fontSize = 22.sp) },
        singleLine = true,
        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Done),
        keyboardActions = KeyboardActions(onDone = { submit() }),
        modifier = Modifier.fillMaxWidth().focusRequester(focus).testTag("new_list_name"),
      )
      LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        items(suggestions.toList()) { s ->
          SuggestionChip(onClick = { name = s }, label = { Text(s) })
        }
      }
      Text(stringResource(R.string.pick_icon), style = MaterialTheme.typography.labelLarge)
      FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        ListEmojis.forEach { e ->
          FilterChip(selected = e == emoji, onClick = { emoji = e }, label = { Text(e, fontSize = 20.sp) })
        }
      }
      Button(
        onClick = { submit() },
        modifier = Modifier.fillMaxWidth().height(52.dp).testTag("create_list_button"),
      ) { Text(stringResource(R.string.create_and_add_items)) }
      Spacer(Modifier.height(12.dp))
    }
  }
}
