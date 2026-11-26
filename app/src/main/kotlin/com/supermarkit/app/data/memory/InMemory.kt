package com.supermarkit.app.data.memory

import com.supermarkit.app.data.AppContainer
import com.supermarkit.app.data.AuthRepository
import com.supermarkit.app.data.ImageSearchService
import com.supermarkit.app.data.ImageSuggestion
import com.supermarkit.app.data.SettingsRepository
import com.supermarkit.app.data.ShoppingRepository
import com.supermarkit.app.data.normalizeEmail
import com.supermarkit.app.domain.Catalog
import com.supermarkit.app.domain.SessionLogic
import com.supermarkit.app.model.AppSettings
import com.supermarkit.app.model.AppUser
import com.supermarkit.app.model.Category
import com.supermarkit.app.model.FrequentItem
import com.supermarkit.app.model.GroceryItem
import com.supermarkit.app.model.InboxEntry
import com.supermarkit.app.model.ItemState
import com.supermarkit.app.model.SessionState
import com.supermarkit.app.model.ShoppingList
import com.supermarkit.app.model.ShoppingSession
import com.supermarkit.app.model.Store
import com.supermarkit.app.model.ThemeMode
import java.util.concurrent.atomic.AtomicLong
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update

/** Shared "server" state, so several in-memory users can collaborate (used by tests). */
class InMemoryBackend {
  private val ids = AtomicLong(1)
  fun newId(prefix: String) = "$prefix${ids.getAndIncrement()}"
  private val clock = AtomicLong(1_700_000_000_000)
  fun now() = clock.addAndGet(1000)
  fun currentTime() = clock.get()

  val lists = MutableStateFlow<Map<String, ShoppingList>>(emptyMap())
  val items = MutableStateFlow<Map<String, Map<String, GroceryItem>>>(emptyMap())
  val sessions = MutableStateFlow<Map<String, Map<String, ShoppingSession>>>(emptyMap())
  val stores = MutableStateFlow<Map<String, Map<String, Store>>>(emptyMap()) // uid -> stores
  val frequent = MutableStateFlow<Map<String, Map<String, FrequentItem>>>(emptyMap()) // uid -> items
  val inbox = MutableStateFlow<Map<String, Map<String, InboxEntry>>>(emptyMap()) // listId -> entries
  val voiceList = MutableStateFlow<Map<String, String?>>(emptyMap()) // uid -> listId

  /** What the Keep bridge does: drop raw text into a list's inbox. */
  fun pushInbox(listId: String, text: String, source: String = "google_home"): String {
    val id = newId("inbox")
    inbox.update { it + (listId to (it[listId].orEmpty() + (id to InboxEntry(id, text, source, now())))) }
    return id
  }
}

class InMemoryAuth(initial: AppUser? = null) : AuthRepository {
  private val user = MutableStateFlow(initial)
  override val currentUser: StateFlow<AppUser?> = user.asStateFlow()
  var lastToken: String? = null

  override suspend fun signInWithGoogleIdToken(idToken: String) {
    lastToken = idToken
    user.value = parseTestToken(idToken)
  }

  fun signInAs(u: AppUser) { user.value = u }

  override fun signOut() { user.value = null }

  companion object {
    /** Accepts the same fake token format the Firebase Auth emulator accepts. */
    fun parseTestToken(token: String): AppUser {
      fun field(name: String) = Regex("\"$name\"\\s*:\\s*\"([^\"]*)\"").find(token)?.groupValues?.get(1)
      val email = field("email") ?: "user@example.com"
      return AppUser(uid = field("sub") ?: email, email = email, displayName = field("name") ?: email.substringBefore('@'))
    }
  }
}

class InMemoryShoppingRepository(
  private val db: InMemoryBackend,
  private val auth: AuthRepository,
) : ShoppingRepository {

  private fun me(): AppUser = auth.currentUser.value ?: error("Not signed in")

  override fun observeLists(): Flow<List<ShoppingList>> =
    combine(db.lists, auth.currentUser) { lists, user ->
      val email = user?.email?.let(::normalizeEmail) ?: return@combine emptyList()
      lists.values.filter { email in it.memberEmails }.sortedByDescending { it.updatedAt }
    }.distinctUntilChanged()

  override fun observeList(listId: String): Flow<ShoppingList?> = db.lists.map { it[listId] }.distinctUntilChanged()

  override suspend fun createList(name: String, emoji: String): String {
    val u = me()
    val id = db.newId("list")
    val email = normalizeEmail(u.email)
    val now = db.now()
    db.lists.update {
      it + (id to ShoppingList(id, name, emoji, u.uid, email, listOf(email), mapOf(email to u.displayName), 0, null, now, now))
    }
    return id
  }

  private fun touch(listId: String, f: (ShoppingList) -> ShoppingList) {
    db.lists.update { m -> m[listId]?.let { m + (listId to f(it).copy(updatedAt = db.now())) } ?: m }
  }

  override suspend fun duplicateList(listId: String, name: String): String {
    val source = db.lists.value[listId] ?: error("No such list")
    val newId = createList(name, source.emoji)
    val u = me()
    val copies = db.items.value[listId].orEmpty().values.associate { item ->
      val id = db.newId("item")
      id to item.copy(id = id, addedBy = u.displayName, createdAt = db.now())
    }
    db.items.update { it + (newId to copies) }
    touch(newId) { it.copy(itemCount = copies.size) }
    return newId
  }

  override suspend fun renameList(listId: String, name: String, emoji: String) = touch(listId) { it.copy(name = name, emoji = emoji) }

  override suspend fun deleteList(listId: String) {
    db.lists.update { it - listId }
    db.items.update { it - listId }
    db.sessions.update { it - listId }
  }

  override suspend fun leaveList(listId: String) {
    val email = normalizeEmail(me().email)
    touch(listId) { it.copy(memberEmails = it.memberEmails - email, memberNames = it.memberNames - email) }
  }

  override suspend fun shareList(listId: String, email: String) {
    val e = normalizeEmail(email)
    touch(listId) { if (e in it.memberEmails) it else it.copy(memberEmails = it.memberEmails + e) }
  }

  override suspend fun unshareList(listId: String, email: String) {
    val e = normalizeEmail(email)
    touch(listId) { it.copy(memberEmails = it.memberEmails - e, memberNames = it.memberNames - e) }
  }

  override fun observeItems(listId: String): Flow<List<GroceryItem>> =
    db.items.map { it[listId].orEmpty().values.sortedBy { i -> i.createdAt } }.distinctUntilChanged()

  override suspend fun addItem(listId: String, item: GroceryItem): String {
    val u = me()
    val id = db.newId("item")
    val stored = item.copy(id = id, addedBy = u.displayName, createdAt = db.now())
    db.items.update { it + (listId to (it[listId].orEmpty() + (id to stored))) }
    touch(listId) { it.copy(itemCount = it.itemCount + 1) }
    val key = Catalog.normalize(item.name)
    db.frequent.update { all ->
      val mine = all[u.uid].orEmpty()
      val prev = mine[key]
      val f = FrequentItem(item.name, item.category, item.unit, item.picture ?: prev?.picture, (prev?.count ?: 0) + 1)
      all + (u.uid to (mine + (key to f)))
    }
    return id
  }

  override suspend fun updateItem(listId: String, item: GroceryItem) {
    db.items.update { all ->
      val m = all[listId].orEmpty()
      if (item.id !in m) all else all + (listId to (m + (item.id to item)))
    }
    touch(listId) { it }
    val u = me()
    val key = Catalog.normalize(item.name)
    db.frequent.update { all ->
      val mine = all[u.uid].orEmpty()
      val prev = mine[key]
      val f = FrequentItem(item.name, item.category, item.unit, item.picture ?: prev?.picture, prev?.count ?: 1)
      all + (u.uid to (mine + (key to f)))
    }
  }

  override suspend fun deleteItem(listId: String, itemId: String) {
    var removed = false
    db.items.update { all ->
      val m = all[listId].orEmpty()
      removed = itemId in m
      all + (listId to (m - itemId))
    }
    if (removed) touch(listId) { it.copy(itemCount = (it.itemCount - 1).coerceAtLeast(0)) }
  }

  override fun observeSession(listId: String, sessionId: String): Flow<ShoppingSession?> =
    db.sessions.map { it[listId]?.get(sessionId) }.distinctUntilChanged()

  override fun observeHistory(listId: String): Flow<List<ShoppingSession>> =
    db.sessions.map { m ->
      m[listId].orEmpty().values.filter { it.state == SessionState.FINISHED }.sortedByDescending { it.finishedAt ?: 0 }
    }.distinctUntilChanged()

  private fun updateSession(listId: String, sessionId: String, f: (ShoppingSession) -> ShoppingSession) {
    db.sessions.update { all ->
      val m = all[listId].orEmpty()
      val s = m[sessionId] ?: return@update all
      all + (listId to (m + (sessionId to f(s))))
    }
  }

  override suspend fun startSession(listId: String, store: Store?): String {
    val existing = db.lists.value[listId]?.activeSessionId
    if (existing != null && db.sessions.value[listId]?.get(existing)?.state != SessionState.FINISHED &&
      db.sessions.value[listId]?.containsKey(existing) == true
    ) return existing
    val u = me()
    val id = db.newId("session")
    val s = ShoppingSession(
      id = id, listId = listId, state = SessionState.PREPARE,
      storeId = store?.id, storeName = store?.name, categoryOrder = store?.categoryOrder ?: Category.defaultOrder,
      startedBy = u.uid, startedByName = u.displayName, startedAt = db.now(),
    )
    db.sessions.update { it + (listId to (it[listId].orEmpty() + (id to s))) }
    touch(listId) { it.copy(activeSessionId = id) }
    return id
  }

  override suspend fun setSessionState(listId: String, sessionId: String, state: SessionState) =
    updateSession(listId, sessionId) {
      val w = SessionLogic.stopwatchAfter(it, state, db.now())
      it.copy(state = state, shoppingStartedAt = w.startedAt, shoppingElapsedMs = w.elapsedMs)
    }

  override suspend fun changeSessionStore(listId: String, sessionId: String, store: Store?) =
    updateSession(listId, sessionId) {
      it.copy(storeId = store?.id, storeName = store?.name, categoryOrder = store?.categoryOrder ?: Category.defaultOrder)
    }

  override suspend fun setItemState(listId: String, sessionId: String, itemId: String, state: ItemState) =
    updateSession(listId, sessionId) { it.copy(itemStates = it.itemStates + (itemId to state)) }

  override suspend fun finishSession(
    listId: String, sessionId: String, price: Double?, picked: Int, notFound: Int, total: Int,
    removePickedItemIds: List<String>,
  ) {
    updateSession(listId, sessionId) {
      val w = SessionLogic.stopwatchAfter(it, SessionState.FINISHED, db.now())
      it.copy(
        shoppingStartedAt = w.startedAt, shoppingElapsedMs = w.elapsedMs,
        state = SessionState.FINISHED, price = price, finishedAt = db.now(),
        pickedCount = picked, notFoundCount = notFound, totalCount = total,
      )
    }
    removePickedItemIds.forEach { deleteItem(listId, it) }
    touch(listId) { it.copy(activeSessionId = null) }
  }

  override suspend fun cancelSession(listId: String, sessionId: String) {
    db.sessions.update { all -> all + (listId to (all[listId].orEmpty() - sessionId)) }
    touch(listId) { if (it.activeSessionId == sessionId) it.copy(activeSessionId = null) else it }
  }

  override fun observeStores(): Flow<List<Store>> =
    combine(db.stores, auth.currentUser) { s, u -> s[u?.uid].orEmpty().values.sortedBy { it.name.lowercase() } }

  override suspend fun saveStore(store: Store): String {
    val u = me()
    val id = store.id.ifEmpty { db.newId("store") }
    db.stores.update { all -> all + (u.uid to (all[u.uid].orEmpty() + (id to store.copy(id = id)))) }
    return id
  }

  override suspend fun deleteStore(storeId: String) {
    val u = me()
    db.stores.update { all -> all + (u.uid to (all[u.uid].orEmpty() - storeId)) }
  }

  override fun observeFrequentItems(): Flow<List<FrequentItem>> =
    combine(db.frequent, auth.currentUser) { f, u -> f[u?.uid].orEmpty().values.sortedByDescending { it.count } }

  override fun observeInbox(listId: String): Flow<List<InboxEntry>> =
    db.inbox.map { it[listId].orEmpty().values.sortedBy { e -> e.createdAt } }.distinctUntilChanged()

  override suspend fun claimInboxEntry(listId: String, entryId: String): Boolean {
    var claimed = false
    db.inbox.update { all ->
      val m = all[listId].orEmpty()
      if (entryId in m) { claimed = true; all + (listId to (m - entryId)) } else { claimed = false; all }
    }
    return claimed
  }

  override fun observeVoiceListId(): Flow<String?> =
    combine(db.voiceList, auth.currentUser) { v, u -> v[u?.uid] }.distinctUntilChanged()

  override suspend fun setVoiceListId(listId: String?) {
    val uid = me().uid
    db.voiceList.update { it + (uid to listId) }
  }
}

class InMemorySettings(initial: AppSettings = AppSettings()) : SettingsRepository {
  private val state = MutableStateFlow(initial)
  override val settings: Flow<AppSettings> = state.asStateFlow()
  override suspend fun setTheme(mode: ThemeMode) = state.update { it.copy(theme = mode) }
  override suspend fun setHidePicked(hide: Boolean) = state.update { it.copy(hidePickedItems = hide) }
  override suspend fun setShowStopwatch(show: Boolean) = state.update { it.copy(showStopwatch = show) }
}

class FakeImageSearch(private val results: List<ImageSuggestion> = emptyList()) : ImageSearchService {
  val queries = mutableListOf<String>()
  override suspend fun search(query: String): List<ImageSuggestion> { queries += query; return results }
}

class InMemoryContainer(
  val backend: InMemoryBackend = InMemoryBackend(),
  override val auth: InMemoryAuth = InMemoryAuth(),
  override val settings: SettingsRepository = InMemorySettings(),
  override val images: ImageSearchService = FakeImageSearch(),
  override val isEmulatorMode: Boolean = true,
) : AppContainer {
  override val repo: ShoppingRepository = InMemoryShoppingRepository(backend, auth)
  override val googleWebClientId: String = ""
  override val clock: () -> Long = { backend.currentTime() }
}
