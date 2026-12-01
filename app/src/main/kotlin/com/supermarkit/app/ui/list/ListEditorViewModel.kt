package com.supermarkit.app.ui.list

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.supermarkit.app.data.AddResult
import com.supermarkit.app.data.AppContainer
import com.supermarkit.app.data.addOrMerge
import com.supermarkit.app.data.ImageSuggestion
import com.supermarkit.app.data.firebase.FirestoreShoppingRepository
import com.supermarkit.app.data.isValidEmail
import com.supermarkit.app.data.normalizeEmail
import com.supermarkit.app.domain.Catalog
import com.supermarkit.app.domain.CategoryGroup
import com.supermarkit.app.domain.ItemResolver
import com.supermarkit.app.domain.QuickAddParser
import com.supermarkit.app.domain.SessionLogic
import com.supermarkit.app.domain.Suggestion
import com.supermarkit.app.domain.Suggestions
import com.supermarkit.app.domain.stepFor
import com.supermarkit.app.model.FrequentItem
import com.supermarkit.app.model.GroceryItem
import com.supermarkit.app.model.SessionState
import com.supermarkit.app.model.ShoppingList
import com.supermarkit.app.model.ShoppingSession
import com.supermarkit.app.model.Store
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

@OptIn(ExperimentalCoroutinesApi::class)
class ListEditorViewModel(
  private val c: AppContainer,
  val listId: String,
  private val hebrewUi: Boolean,
) : ViewModel() {

  // Eager: the add logic reads current values (duplicates, history) even before the UI subscribes.
  private val started = SharingStarted.Eagerly

  /** null while loading or once the list was deleted. */
  val list: StateFlow<ShoppingList?> = c.repo.observeList(listId).stateIn(viewModelScope, started, null)
  val items: StateFlow<List<GroceryItem>> = c.repo.observeItems(listId).stateIn(viewModelScope, started, emptyList())
  val frequent: StateFlow<List<FrequentItem>> = c.repo.observeFrequentItems().stateIn(viewModelScope, started, emptyList())
  val stores: StateFlow<List<Store>> = c.repo.observeStores().stateIn(viewModelScope, started, emptyList())

  val activeSession: StateFlow<ShoppingSession?> = list
    .flatMapLatest { l ->
      val sid = l?.activeSessionId
      if (sid == null) flowOf(null) else c.repo.observeSession(listId, sid)
    }
    .map { s -> s?.takeIf { it.state != SessionState.FINISHED } }
    .stateIn(viewModelScope, started, null)

  val groups: StateFlow<List<CategoryGroup>> = items.map { SessionLogic.groupForEditing(it) }
    .stateIn(viewModelScope, started, emptyList())

  val input = MutableStateFlow("")

  val suggestions: StateFlow<List<Suggestion>> = combine(input, frequent, items) { text, freq, its ->
    Suggestions.forInput(text, freq, its, hebrewUi)
  }.stateIn(viewModelScope, started, emptyList())

  val isOwner: Boolean get() = list.value?.ownerId == c.auth.currentUser.value?.uid
  val myEmail: String get() = normalizeEmail(c.auth.currentUser.value?.email ?: "")

  init {
    // Make sure invited members show up by name for everyone.
    viewModelScope.launch {
      val l = list.filterNotNull().first()
      (c.repo as? FirestoreShoppingRepository)?.let { runCatching { it.registerMyName(l) } }
    }
  }

  /** Adds everything typed in the quick-add bar (supports "2 milk", several lines, commas). */
  suspend fun submitInput(): AddResult {
    val text = input.value
    val entries = QuickAddParser.parseAll(text)
    if (entries.isEmpty()) return AddResult(emptyList(), emptyList())
    input.value = ""
    return addAll(entries.map { ItemResolver.resolve(it, frequent.value) })
  }

  /** Adds a tapped suggestion, honoring an amount typed before it ("3 ban" + Bananas -> 3 bananas). */
  suspend fun addSuggestion(s: Suggestion): AddResult {
    val segment = QuickAddParser.split(input.value).lastOrNull().orEmpty()
    val parsed = QuickAddParser.parseOne(segment.ifBlank { s.name })
    val previous = QuickAddParser.split(input.value).dropLast(1)
    input.value = ""
    val extra = previous.map { ItemResolver.resolve(QuickAddParser.parseOne(it), frequent.value) }
    return addAll(extra + ItemResolver.resolve(parsed, frequent.value, template = s))
  }

  private suspend fun addAll(newItems: List<GroceryItem>): AddResult = c.repo.addOrMerge(listId, items.value, newItems)

  fun changeQuantity(item: GroceryItem, direction: Int) = viewModelScope.launch {
    val step = stepFor(item.unit)
    val q = item.quantity + direction * step
    if (q <= 0.0) return@launch
    c.repo.updateItem(listId, item.copy(quantity = q))
  }

  fun saveItem(item: GroceryItem) = viewModelScope.launch {
    if (item.id.isEmpty()) c.repo.addItem(listId, item) else c.repo.updateItem(listId, item)
  }

  fun deleteItem(item: GroceryItem) = viewModelScope.launch { c.repo.deleteItem(listId, item.id) }

  fun setNoNeed(item: GroceryItem, noNeed: Boolean) = viewModelScope.launch {
    if (item.noNeed != noNeed) c.repo.updateItem(listId, item.copy(noNeed = noNeed))
  }

  fun restoreItem(item: GroceryItem) = viewModelScope.launch { c.repo.addItem(listId, item.copy(id = "")) }

  fun rename(name: String, emoji: String) = viewModelScope.launch {
    if (name.isNotBlank()) c.repo.renameList(listId, name.trim(), emoji)
  }

  /** @return false when the email is invalid. */
  fun share(email: String): Boolean {
    if (!isValidEmail(email)) return false
    viewModelScope.launch { c.repo.shareList(listId, email) }
    return true
  }

  fun unshare(email: String) = viewModelScope.launch { c.repo.unshareList(listId, email) }

  suspend fun deleteOrLeave() {
    if (isOwner) c.repo.deleteList(listId) else c.repo.leaveList(listId)
  }

  /** @return the id of the new list. */
  suspend fun duplicate(copyName: (String) -> String): String =
    c.repo.duplicateList(listId, copyName(list.value?.name.orEmpty()))

  suspend fun startSession(store: Store?): String = c.repo.startSession(listId, store)

  suspend fun searchImages(item: GroceryItem): List<ImageSuggestion> {
    val entry = Catalog.find(item.name)
    val query = entry?.en ?: item.name
    return runCatching { c.images.search(query) }.getOrDefault(emptyList())
  }
}
