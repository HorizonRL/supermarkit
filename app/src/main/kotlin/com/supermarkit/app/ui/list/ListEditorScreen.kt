@file:OptIn(ExperimentalMaterial3Api::class, ExperimentalFoundationApi::class)

package com.supermarkit.app.ui.list

import com.supermarkit.app.data.AddResult
import android.content.Intent
import androidx.compose.animation.AnimatedVisibility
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
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AddShoppingCart
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material.icons.filled.RemoveShoppingCart
import androidx.compose.material.icons.filled.ShoppingCart
import androidx.compose.material.icons.filled.Storefront
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.material3.SuggestionChip
import androidx.compose.material3.SuggestionChipDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.SwipeToDismissBox
import androidx.compose.material3.SwipeToDismissBoxValue
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.rememberSwipeToDismissBoxState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.ui.AbsoluteAlignment
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import kotlin.math.abs
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.supermarkit.app.R
import com.supermarkit.app.domain.Suggestion
import com.supermarkit.app.model.GroceryItem
import com.supermarkit.app.model.ShoppingList
import com.supermarkit.app.model.Store
import com.supermarkit.app.ui.common.Avatar
import com.supermarkit.app.ui.common.CategoryHeader
import com.supermarkit.app.ui.common.EmptyState
import com.supermarkit.app.ui.common.ItemThumbnail
import com.supermarkit.app.ui.common.LocalAppContainer
import com.supermarkit.app.ui.common.QtyStepper
import com.supermarkit.app.ui.common.amountText
import com.supermarkit.app.ui.common.isHebrewUi
import com.supermarkit.app.ui.home.ListEmojis
import kotlinx.coroutines.launch

@Composable
fun ListEditorScreen(
  listId: String,
  onBack: () -> Unit,
  onOpenSession: (String) -> Unit,
  onHistory: () -> Unit,
  onManageStores: () -> Unit,
  onOpenList: (String) -> Unit = {},
) {
  val container = LocalAppContainer.current
  val hebrew = isHebrewUi()
  val vm: ListEditorViewModel = viewModel { ListEditorViewModel(container, listId, hebrew) }
  val list by vm.list.collectAsState()
  val items by vm.items.collectAsState()
  val groups by vm.groups.collectAsState()
  val input by vm.input.collectAsState()
  val suggestions by vm.suggestions.collectAsState()
  val activeSession by vm.activeSession.collectAsState()
  val stores by vm.stores.collectAsState()

  val scope = rememberCoroutineScope()
  val snackbar = remember { SnackbarHostState() }
  var editing by remember { mutableStateOf<GroceryItem?>(null) }
  var showShare by remember { mutableStateOf(false) }
  var showStart by remember { mutableStateOf(false) }
  var showRename by remember { mutableStateOf(false) }
  var showDelete by remember { mutableStateOf(false) }
  var menuOpen by remember { mutableStateOf(false) }
  val copyFormat = stringResource(R.string.list_copy_name, "%s")
  // A brand-new (empty) list opens ready to type.
  var autoFocus by remember { mutableStateOf(false) }
  LaunchedEffect(list != null) {
    if (list != null && vm.items.value.isEmpty() && (list?.itemCount ?: 0) == 0) autoFocus = true
  }

  val addedMsg = stringResource(R.string.added_items)
  val mergedMsg = stringResource(R.string.amount_updated)
  val deletedMsg = stringResource(R.string.item_deleted)
  val undoLabel = stringResource(R.string.undo)

  fun announce(r: AddResult) {
    if (r.names.isEmpty()) return
    scope.launch {
      snackbar.currentSnackbarData?.dismiss()
      val msg = if (r.merged.isNotEmpty() && r.merged.size == r.names.size) "$mergedMsg: ${r.merged.joinToString()}"
      else "$addedMsg: ${r.names.joinToString()}"
      snackbar.showSnackbar(msg, duration = SnackbarDuration.Short)
    }
  }

  Scaffold(
    snackbarHost = { SnackbarHost(snackbar) },
    topBar = {
      TopAppBar(
        navigationIcon = {
          IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, stringResource(R.string.back)) }
        },
        title = {
          Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.clickable { showRename = true }.testTag("list_title"),
          ) {
            Text(list?.emoji ?: "", fontSize = 22.sp)
            Spacer(Modifier.width(8.dp))
            Text(list?.name ?: "", maxLines = 1, overflow = TextOverflow.Ellipsis)
          }
        },
        actions = {
          IconButton(onClick = { showShare = true }, modifier = Modifier.testTag("share_button")) {
            Icon(Icons.Default.PersonAdd, stringResource(R.string.share))
          }
          IconButton(onClick = onHistory, modifier = Modifier.testTag("history_button")) {
            Icon(Icons.Default.History, stringResource(R.string.history))
          }
          Box {
            IconButton(onClick = { menuOpen = true }, modifier = Modifier.testTag("list_menu")) {
              Icon(Icons.Default.MoreVert, stringResource(R.string.more))
            }
            DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
              DropdownMenuItem(
                text = { Text(stringResource(R.string.rename_list)) },
                leadingIcon = { Icon(Icons.Default.Edit, null) },
                onClick = { menuOpen = false; showRename = true },
              )
              DropdownMenuItem(
                text = { Text(stringResource(R.string.duplicate_list)) },
                leadingIcon = { Icon(Icons.Default.ContentCopy, null) },
                onClick = {
                  menuOpen = false
                  scope.launch { onOpenList(vm.duplicate { copyFormat.format(it) }) }
                },
                modifier = Modifier.testTag("menu_duplicate"),
              )
              DropdownMenuItem(
                text = { Text(stringResource(R.string.manage_stores)) },
                leadingIcon = { Icon(Icons.Default.Storefront, null) },
                onClick = { menuOpen = false; onManageStores() },
              )
              DropdownMenuItem(
                text = { Text(stringResource(if (vm.isOwner) R.string.delete_list else R.string.leave_list)) },
                leadingIcon = { Icon(Icons.Default.Delete, null) },
                onClick = { menuOpen = false; showDelete = true },
                modifier = Modifier.testTag("delete_list"),
              )
            }
          }
        },
      )
    },
    bottomBar = {
      Surface(tonalElevation = 3.dp, shadowElevation = 8.dp) {
        Column(Modifier.navigationBarsPadding().imePadding()) {
          if (input.isBlank() && items.isNotEmpty() && activeSession == null) {
            Button(
              onClick = { showStart = true },
              modifier = Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, top = 10.dp).height(50.dp)
                .testTag("start_shopping"),
            ) {
              Icon(Icons.Default.ShoppingCart, null)
              Spacer(Modifier.width(8.dp))
              Text(stringResource(R.string.start_shopping_n, items.size))
            }
          }
          QuickAddBar(
            autoFocus = autoFocus,
            input = input,
            onInput = { vm.input.value = it },
            suggestions = suggestions,
            onSubmit = { scope.launch { announce(vm.submitInput()) } },
            onSuggestion = { s -> scope.launch { announce(vm.addSuggestion(s)) } },
          )
        }
      }
    },
  ) { pad ->
    LazyColumn(
      Modifier.fillMaxSize().padding(pad).testTag("items_list"),
      contentPadding = PaddingValues(bottom = 16.dp),
    ) {
      activeSession?.let { s ->
        item(key = "session_banner") {
          Card(
            onClick = { onOpenSession(s.id) },
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.tertiaryContainer),
            modifier = Modifier.fillMaxWidth().padding(12.dp).testTag("session_banner"),
          ) {
            Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
              Text("🛍️", fontSize = 26.sp)
              Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                Text(
                  stringResource(R.string.session_in_progress_by, s.startedByName),
                  style = MaterialTheme.typography.titleSmall,
                )
                Text(
                  stringResource(R.string.tap_to_follow),
                  style = MaterialTheme.typography.bodySmall,
                )
              }
            }
          }
        }
      }
      if (items.isEmpty() && list != null) {
        item(key = "empty") {
          EmptyState("📝", stringResource(R.string.empty_list_title), stringResource(R.string.empty_list_body))
        }
      }
      groups.forEach { group ->
        stickyHeader(key = "h_${group.category.key}") { CategoryHeader(group.category, group.items.count { !it.noNeed }) }
        items(group.items, key = { it.id }) { item ->
          SwipeNeedRow(
            noNeed = item.noNeed,
            onToggle = { vm.setNoNeed(item, !item.noNeed) },
          ) {
            EditorItemRow(
              item = item,
              onClick = { editing = item },
              onMinus = { vm.changeQuantity(item, -1) },
              onPlus = { vm.changeQuantity(item, +1) },
            )
          }
        }
      }
    }
  }

  editing?.let { item ->
    ItemEditorSheet(
      initial = item,
      onDismiss = { editing = null },
      onSave = { vm.saveItem(it); editing = null },
      onDelete = { item ->
        vm.deleteItem(item)
        editing = null
        scope.launch {
          snackbar.currentSnackbarData?.dismiss()
          val r = snackbar.showSnackbar("$deletedMsg: ${item.name}", undoLabel, duration = SnackbarDuration.Long)
          if (r == SnackbarResult.ActionPerformed) vm.restoreItem(item)
        }
      },
      searchImages = { vm.searchImages(it) },
    )
  }

  val currentList = list
  if (showShare && currentList != null) {
    ShareDialog(
      list = currentList,
      myEmail = vm.myEmail,
      isOwner = vm.isOwner,
      onAdd = { vm.share(it) },
      onRemove = { vm.unshare(it) },
      onDismiss = { showShare = false },
    )
  }
  if (showStart) {
    StartSessionDialog(
      stores = stores,
      onManageStores = { showStart = false; onManageStores() },
      onDismiss = { showStart = false },
      onStart = { store ->
        showStart = false
        scope.launch { onOpenSession(vm.startSession(store)) }
      },
    )
  }
  if (showRename && currentList != null) {
    RenameDialog(currentList, onDismiss = { showRename = false }, onSave = { n, e -> vm.rename(n, e); showRename = false })
  }
  if (showDelete) {
    AlertDialog(
      onDismissRequest = { showDelete = false },
      title = { Text(stringResource(if (vm.isOwner) R.string.delete_list else R.string.leave_list)) },
      text = { Text(stringResource(if (vm.isOwner) R.string.delete_list_confirm else R.string.leave_list_confirm)) },
      confirmButton = {
        TextButton(
          modifier = Modifier.testTag("confirm_delete"),
          onClick = {
            showDelete = false
            scope.launch { vm.deleteOrLeave(); onBack() }
          },
        ) { Text(stringResource(if (vm.isOwner) R.string.delete else R.string.leave), color = MaterialTheme.colorScheme.error) }
      },
      dismissButton = { TextButton(onClick = { showDelete = false }) { Text(stringResource(R.string.cancel)) } },
    )
  }
}

@Composable
private fun QuickAddBar(
  autoFocus: Boolean,
  input: String,
  onInput: (String) -> Unit,
  suggestions: List<Suggestion>,
  onSubmit: () -> Unit,
  onSuggestion: (Suggestion) -> Unit,
) {
  val focus = remember { FocusRequester() }
  LaunchedEffect(autoFocus) { if (autoFocus) runCatching { focus.requestFocus() } }
  Column(Modifier.fillMaxWidth().padding(vertical = 8.dp)) {
    if (suggestions.isNotEmpty()) {
      LazyRow(
        contentPadding = PaddingValues(horizontal = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        modifier = Modifier.testTag("suggestions"),
      ) {
        items(suggestions, key = { it.name }) { s ->
          SuggestionChip(
            onClick = { onSuggestion(s) },
            label = { Text(s.name + if (s.inList) " ✓" else "") },
            icon = { Text(s.category.emoji) },
            colors = if (s.fromHistory) SuggestionChipDefaults.suggestionChipColors(
              containerColor = MaterialTheme.colorScheme.secondaryContainer,
            ) else SuggestionChipDefaults.suggestionChipColors(),
            modifier = Modifier.testTag("suggestion_${s.name}"),
          )
        }
      }
    }
    Row(
      Modifier.fillMaxWidth().padding(horizontal = 12.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      OutlinedTextField(
        value = input,
        onValueChange = { v ->
          // A pasted multi-line list is kept; pressing enter on a single line submits.
          if (v.endsWith("\n") && !input.contains('\n') && v.count { it == '\n' } == 1) {
            onInput(v.trimEnd('\n')); onSubmit()
          } else onInput(v)
        },
        placeholder = { Text(stringResource(R.string.quick_add_hint)) },
        maxLines = 4,
        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Send),
        keyboardActions = KeyboardActions(onSend = { onSubmit() }),
        trailingIcon = {
          if (input.isNotEmpty()) IconButton(onClick = { onInput("") }) {
            Icon(Icons.Default.Close, stringResource(R.string.clear))
          }
        },
        shape = MaterialTheme.shapes.extraLarge,
        modifier = Modifier.weight(1f).focusRequester(focus).testTag("quick_add_field"),
      )
      Spacer(Modifier.width(8.dp))
      FilledIconButton(
        onClick = onSubmit,
        enabled = input.isNotBlank(),
        modifier = Modifier.size(52.dp).testTag("quick_add_button"),
      ) { Icon(if (input.isBlank()) Icons.Default.Add else Icons.AutoMirrored.Filled.Send, stringResource(R.string.add)) }
    }
  }
}

/** How far, as a share of the row's width, the finger must drag before a swipe counts. */
private const val SWIPE_DRAG_FRACTION = 0.4f

/**
 * Swipe right-to-left to mark an item "no need"; on a "no need" item, swipe left-to-right to need it
 * again. Directions are physical (the same in LTR and RTL layouts). Only the one direction that makes
 * sense for the item's state is enabled, and it needs a real drag of [SWIPE_DRAG_FRACTION] of the
 * row's width: a short, quick flick bounces back. Deleting is done from the item's editor sheet.
 */
@Composable
private fun SwipeNeedRow(noNeed: Boolean, onToggle: () -> Unit, content: @Composable () -> Unit) {
  val state = rememberSwipeToDismissBoxState(positionalThreshold = { it * SWIPE_DRAG_FRACTION })
  val scope = rememberCoroutineScope()
  var width by remember { mutableIntStateOf(0) }
  // Horizontal distance the finger moved in the last gesture, measured on the row itself (which
  // doesn't move), so the fling animation that follows can't inflate it.
  var lastDrag by remember { mutableFloatStateOf(0f) }
  // Physical right-to-left is "end to start" in LTR but "start to end" in RTL.
  val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
  val swipeLeftEnabled = !noNeed
  SwipeToDismissBox(
    state = state,
    modifier = Modifier
      .onSizeChanged { width = it.width }
      .pointerInput(Unit) {
        awaitEachGesture {
          val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
          var x = down.position.x
          while (true) {
            val change = awaitPointerEvent(PointerEventPass.Initial).changes.firstOrNull { it.id == down.id } ?: break
            x = change.position.x
            if (!change.pressed) break
          }
          lastDrag = abs(x - down.position.x)
        }
      },
    enableDismissFromEndToStart = swipeLeftEnabled != rtl,
    enableDismissFromStartToEnd = swipeLeftEnabled == rtl,
    onDismiss = {
      scope.launch {
        if (width > 0 && lastDrag >= width * SWIPE_DRAG_FRACTION) onToggle()
        state.snapTo(SwipeToDismissBoxValue.Settled)
      }
    },
    backgroundContent = {
      Box(
        Modifier
          .fillMaxSize()
          .background(if (noNeed) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant)
          .padding(horizontal = 24.dp),
        contentAlignment = if (noNeed) AbsoluteAlignment.CenterLeft else AbsoluteAlignment.CenterRight,
      ) {
        if (noNeed) Icon(Icons.Default.AddShoppingCart, stringResource(R.string.need_again), tint = MaterialTheme.colorScheme.onPrimaryContainer)
        else Icon(Icons.Default.RemoveShoppingCart, stringResource(R.string.no_need), tint = MaterialTheme.colorScheme.onSurfaceVariant)
      }
    },
  ) { content() }
}

@Composable
private fun EditorItemRow(item: GroceryItem, onClick: () -> Unit, onMinus: () -> Unit, onPlus: () -> Unit) {
  Row(
    Modifier
      .fillMaxWidth()
      .background(MaterialTheme.colorScheme.background)
      .clickable(onClick = onClick)
      .padding(horizontal = 16.dp, vertical = 8.dp)
      .alpha(if (item.noNeed) 0.38f else 1f)
      .semantics { if (item.noNeed) stateDescription = "no_need" }
      .testTag("item_${item.name}"),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    ItemThumbnail(item.picture, item.category)
    Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
      Text(item.name, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
      if (item.noNeed) {
        Text(
          stringResource(R.string.no_need),
          style = MaterialTheme.typography.bodySmall,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
      } else if (item.addedBy.isNotEmpty()) {
        Text(
          stringResource(R.string.added_by, item.addedBy),
          style = MaterialTheme.typography.bodySmall,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
      }
    }
    QtyStepper(item.quantity, item.unit, onMinus, onPlus, tagPrefix = "${item.name}_")
  }
}

@Composable
private fun ShareDialog(
  list: ShoppingList,
  myEmail: String,
  isOwner: Boolean,
  onAdd: (String) -> Boolean,
  onRemove: (String) -> Unit,
  onDismiss: () -> Unit,
) {
  val context = LocalContext.current
  var email by remember { mutableStateOf("") }
  var invalid by remember { mutableStateOf(false) }
  val inviteText = stringResource(R.string.invite_text, list.name)
  val shareTitle = stringResource(R.string.send_invite)
  AlertDialog(
    onDismissRequest = onDismiss,
    title = { Text(stringResource(R.string.share_list)) },
    text = {
      Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(stringResource(R.string.share_explain), style = MaterialTheme.typography.bodyMedium)
        list.memberEmails.forEach { e ->
          ListItem(
            leadingContent = { Avatar(list.memberNames[e] ?: e, 36.dp) },
            headlineContent = { Text(list.memberNames[e] ?: e, maxLines = 1, overflow = TextOverflow.Ellipsis) },
            supportingContent = {
              Text(
                when {
                  e == list.ownerEmail -> stringResource(R.string.owner)
                  list.memberNames[e] == null -> stringResource(R.string.invited) + " · $e"
                  else -> e
                },
                maxLines = 1, overflow = TextOverflow.Ellipsis,
              )
            },
            trailingContent = {
              if (isOwner && e != myEmail) IconButton(onClick = { onRemove(e) }, modifier = Modifier.testTag("remove_member_$e")) {
                Icon(Icons.Default.Close, stringResource(R.string.remove))
              }
            },
            modifier = Modifier.testTag("member_$e"),
          )
        }
        HorizontalDivider()
        Row(verticalAlignment = Alignment.CenterVertically) {
          OutlinedTextField(
            value = email,
            onValueChange = { email = it; invalid = false },
            label = { Text(stringResource(R.string.invite_by_email)) },
            isError = invalid,
            supportingText = { if (invalid) Text(stringResource(R.string.invalid_email)) },
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Done),
            keyboardActions = KeyboardActions(onDone = { if (onAdd(email)) email = "" else invalid = true }),
            modifier = Modifier.weight(1f).testTag("share_email"),
          )
          IconButton(
            onClick = { if (onAdd(email)) email = "" else invalid = true },
            modifier = Modifier.testTag("share_add"),
          ) { Icon(Icons.Default.PersonAdd, stringResource(R.string.add)) }
        }
        OutlinedButton(onClick = {
          val send = Intent(Intent.ACTION_SEND).apply { type = "text/plain"; putExtra(Intent.EXTRA_TEXT, inviteText) }
          context.startActivity(Intent.createChooser(send, shareTitle))
        }) { Text(shareTitle) }
      }
    },
    confirmButton = { TextButton(onClick = onDismiss, modifier = Modifier.testTag("share_done")) { Text(stringResource(R.string.done)) } },
  )
}

@Composable
private fun StartSessionDialog(
  stores: List<Store>,
  onManageStores: () -> Unit,
  onDismiss: () -> Unit,
  onStart: (Store?) -> Unit,
) {
  var selected by remember { mutableStateOf<Store?>(null) }
  AlertDialog(
    onDismissRequest = onDismiss,
    title = { Text(stringResource(R.string.start_session_title)) },
    text = {
      Column {
        Text(stringResource(R.string.choose_store), style = MaterialTheme.typography.bodyMedium)
        Spacer(Modifier.height(8.dp))
        StoreOption(stringResource(R.string.no_store_default_order), selected == null, "store_option_default") { selected = null }
        stores.forEach { s -> StoreOption(s.name, selected?.id == s.id, "store_option_${s.name}") { selected = s } }
        TextButton(onClick = onManageStores) {
          Icon(Icons.Default.Storefront, null)
          Spacer(Modifier.width(8.dp))
          Text(stringResource(R.string.manage_stores))
        }
      }
    },
    confirmButton = {
      Button(onClick = { onStart(selected) }, modifier = Modifier.testTag("confirm_start_session")) {
        Text(stringResource(R.string.start))
      }
    },
    dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.cancel)) } },
  )
}

@Composable
private fun StoreOption(label: String, selected: Boolean, tag: String, onClick: () -> Unit) {
  Row(
    Modifier.fillMaxWidth().clickable(onClick = onClick).padding(vertical = 4.dp).testTag(tag),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    RadioButton(selected = selected, onClick = onClick)
    Text(label)
  }
}

@Composable
private fun RenameDialog(list: ShoppingList, onDismiss: () -> Unit, onSave: (String, String) -> Unit) {
  var name by remember { mutableStateOf(list.name) }
  var emoji by remember { mutableStateOf(list.emoji) }
  AlertDialog(
    onDismissRequest = onDismiss,
    title = { Text(stringResource(R.string.rename_list)) },
    text = {
      Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        OutlinedTextField(name, { name = it }, singleLine = true, modifier = Modifier.testTag("rename_field"))
        LazyRow(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
          items(ListEmojis) { e ->
            TextButton(onClick = { emoji = e }) {
              Text(e, fontSize = if (e == emoji) 28.sp else 20.sp)
            }
          }
        }
      }
    },
    confirmButton = { TextButton(onClick = { onSave(name, emoji) }, modifier = Modifier.testTag("rename_save")) { Text(stringResource(R.string.save)) } },
    dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.cancel)) } },
  )
}

@Composable
fun itemsCountLabel(n: Int) = pluralStringResource(R.plurals.items_count, n, n)

@Composable
fun amountLabel(item: GroceryItem) = amountText(item.quantity, item.unit)
