package com.supermarkit.app.ui.session

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.supermarkit.app.data.AppContainer
import com.supermarkit.app.domain.CategoryGroup
import com.supermarkit.app.domain.Progress
import com.supermarkit.app.domain.SessionLogic
import com.supermarkit.app.model.AppSettings
import com.supermarkit.app.model.Category
import com.supermarkit.app.model.GroceryItem
import com.supermarkit.app.model.ItemState
import com.supermarkit.app.model.SessionState
import com.supermarkit.app.model.ShoppingList
import com.supermarkit.app.model.ShoppingSession
import com.supermarkit.app.model.Store
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

data class SessionUi(
  val session: ShoppingSession? = null,
  val groups: List<CategoryGroup> = emptyList(),
  val presentCategories: List<Category> = emptyList(),
  val progress: Progress = Progress(0, 0, 0),
  val hiddenPicked: Int = 0,
  val hidePicked: Boolean = false,
  val loaded: Boolean = false,
)

class SessionViewModel(
  private val c: AppContainer,
  val listId: String,
  val sessionId: String,
) : ViewModel() {
  private val started = SharingStarted.Eagerly

  val list: StateFlow<ShoppingList?> = c.repo.observeList(listId).stateIn(viewModelScope, started, null)
  /** Only the items needed this time; "no need" items stay on the list but are left out of the trip. */
  val items: StateFlow<List<GroceryItem>> = c.repo.observeItems(listId)
    .map { all -> all.filterNot { it.noNeed } }
    .stateIn(viewModelScope, started, emptyList())
  val session: StateFlow<ShoppingSession?> = c.repo.observeSession(listId, sessionId).stateIn(viewModelScope, started, null)
  val settings: StateFlow<AppSettings> = c.settings.settings.stateIn(viewModelScope, started, AppSettings())
  val stores: StateFlow<List<Store>> = c.repo.observeStores().stateIn(viewModelScope, started, emptyList())

  val query = MutableStateFlow("")
  val categoryFilter = MutableStateFlow<Set<Category>>(emptySet())

  private val filters = combine(query, categoryFilter, settings) { q, cats, s -> Triple(q, cats, s.hidePickedItems) }

  val ui: StateFlow<SessionUi> = combine(session, items, filters) { s, its, (q, cats, hide) ->
    if (s == null) return@combine SessionUi()
    val states = s.itemStates
    val visible = SessionLogic.filter(its, q, cats, states, hidePicked = hide)
    val matchingIgnoringHide = SessionLogic.filter(its, q, cats, states, hidePicked = false)
    SessionUi(
      session = s,
      groups = SessionLogic.groupByStoreOrder(visible, s.categoryOrder),
      presentCategories = SessionLogic.groupByStoreOrder(its, s.categoryOrder).map { it.category },
      progress = SessionLogic.progress(its, states),
      hiddenPicked = matchingIgnoringHide.size - visible.size,
      hidePicked = hide,
      loaded = true,
    )
  }.stateIn(viewModelScope, started, SessionUi())

  fun toggleCategory(c: Category) {
    categoryFilter.value = categoryFilter.value.let { if (c in it) it - c else it + c }
  }

  fun setHidePicked(hide: Boolean) = viewModelScope.launch { c.settings.setHidePicked(hide) }

  /** @return false if items can't be marked in the current state. */
  fun tap(item: GroceryItem): Boolean {
    val s = session.value ?: return false
    if (!SessionLogic.canMarkItems(s.state)) return false
    viewModelScope.launch { c.repo.setItemState(listId, sessionId, item.id, SessionLogic.onTap(s.stateOf(item.id))) }
    return true
  }

  fun toggleNotFound(item: GroceryItem): Boolean {
    val s = session.value ?: return false
    if (!SessionLogic.canMarkItems(s.state)) return false
    viewModelScope.launch {
      c.repo.setItemState(listId, sessionId, item.id, SessionLogic.onToggleNotFound(s.stateOf(item.id)))
    }
    return true
  }

  fun startShopping() = moveTo(SessionState.SHOPPING)
  fun backToPrepare() = moveTo(SessionState.PREPARE)

  private fun moveTo(state: SessionState) {
    val s = session.value ?: return
    if (SessionLogic.canTransition(s.state, state)) viewModelScope.launch { c.repo.setSessionState(listId, sessionId, state) }
  }

  fun changeStore(store: Store?) = viewModelScope.launch { c.repo.changeSessionStore(listId, sessionId, store) }

  suspend fun finish(price: Double?, removePicked: Boolean) {
    val s = session.value ?: return
    val its = items.value
    val p = SessionLogic.progress(its, s.itemStates)
    val pickedIds = its.filter { s.stateOf(it.id) == ItemState.PICKED }.map { it.id }
    c.repo.finishSession(
      listId, sessionId, price, p.picked, p.notFound, p.total,
      removePickedItemIds = if (removePicked) pickedIds else emptyList(),
    )
  }

  suspend fun cancel() = c.repo.cancelSession(listId, sessionId)
}

class HistoryViewModel(c: AppContainer, listId: String) : ViewModel() {
  val list: StateFlow<ShoppingList?> = c.repo.observeList(listId).stateIn(viewModelScope, SharingStarted.Eagerly, null)
  val history: StateFlow<List<ShoppingSession>?> = c.repo.observeHistory(listId)
    .map<List<ShoppingSession>, List<ShoppingSession>?> { l -> l.sortedByDescending { it.finishedAt ?: 0L } }
    .stateIn(viewModelScope, SharingStarted.Eagerly, null)
}
