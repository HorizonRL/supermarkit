package com.supermarkit.app.data

import com.supermarkit.app.model.AppSettings
import com.supermarkit.app.model.AppUser
import com.supermarkit.app.model.FrequentItem
import com.supermarkit.app.model.GroceryItem
import com.supermarkit.app.model.InboxEntry
import com.supermarkit.app.model.ItemState
import com.supermarkit.app.model.SessionState
import com.supermarkit.app.model.ShoppingList
import com.supermarkit.app.model.ShoppingSession
import com.supermarkit.app.model.Store
import com.supermarkit.app.model.ThemeMode
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.StateFlow

interface AuthRepository {
  val currentUser: StateFlow<AppUser?>
  suspend fun signInWithGoogleIdToken(idToken: String)
  fun signOut()
}

interface ShoppingRepository {
  // Lists
  fun observeLists(): Flow<List<ShoppingList>>
  fun observeList(listId: String): Flow<ShoppingList?>
  suspend fun createList(name: String, emoji: String): String
  suspend fun renameList(listId: String, name: String, emoji: String)
  /** Copies the list and its items into a new, unshared list owned by the current user. */
  suspend fun duplicateList(listId: String, name: String): String
  suspend fun deleteList(listId: String)
  suspend fun leaveList(listId: String)
  suspend fun shareList(listId: String, email: String)
  suspend fun unshareList(listId: String, email: String)

  // Items
  fun observeItems(listId: String): Flow<List<GroceryItem>>
  suspend fun addItem(listId: String, item: GroceryItem): String
  suspend fun updateItem(listId: String, item: GroceryItem)
  suspend fun deleteItem(listId: String, itemId: String)

  // Sessions
  fun observeSession(listId: String, sessionId: String): Flow<ShoppingSession?>
  fun observeHistory(listId: String): Flow<List<ShoppingSession>>
  suspend fun startSession(listId: String, store: Store?): String
  suspend fun setSessionState(listId: String, sessionId: String, state: SessionState)
  suspend fun changeSessionStore(listId: String, sessionId: String, store: Store?)
  suspend fun setItemState(listId: String, sessionId: String, itemId: String, state: ItemState)
  suspend fun finishSession(
    listId: String,
    sessionId: String,
    price: Double?,
    picked: Int,
    notFound: Int,
    total: Int,
    removePickedItemIds: List<String>,
  )
  suspend fun cancelSession(listId: String, sessionId: String)

  // Stores
  fun observeStores(): Flow<List<Store>>
  suspend fun saveStore(store: Store): String
  suspend fun deleteStore(storeId: String)

  // Smart suggestions from the user's own history
  fun observeFrequentItems(): Flow<List<FrequentItem>>

  // Voice inbox (Google Home -> Google Keep -> Keep bridge -> lists/{id}/inbox)
  /** Completes with an error if the listener fails; [VoiceInboxProcessor] retries. */
  fun observeInbox(listId: String): Flow<List<InboxEntry>>
  /** Removes the entry if it's still there. @return true if this call removed it (so this device should add it). */
  suspend fun claimInboxEntry(listId: String, entryId: String): Boolean
  /** The list that voice items go to; stored in Firestore so the Keep bridge can read it. */
  fun observeVoiceListId(): Flow<String?>
  suspend fun setVoiceListId(listId: String?)
}

interface SettingsRepository {
  val settings: Flow<AppSettings>
  suspend fun setTheme(mode: ThemeMode)
  suspend fun setHidePicked(hide: Boolean)
  suspend fun setShowStopwatch(show: Boolean)
}

data class ImageSuggestion(val thumbUrl: String, val fullUrl: String, val source: String)

interface ImageSearchService {
  suspend fun search(query: String): List<ImageSuggestion>
}

/** Everything the UI needs; swapped for in-memory fakes in tests. */
interface AppContainer {
  val auth: AuthRepository
  val repo: ShoppingRepository
  val settings: SettingsRepository
  val images: ImageSearchService
  /** True when talking to the local Firebase Emulator Suite (enables test Google accounts). */
  val isEmulatorMode: Boolean
  /** Server client id for Google Sign-In via Credential Manager. */
  val googleWebClientId: String
  /** Wall clock in epoch millis; tests replace it to control "this month". */
  val clock: () -> Long get() = { System.currentTimeMillis() }
}

fun normalizeEmail(email: String) = email.trim().lowercase()

fun isValidEmail(email: String) = Regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$").matches(email.trim())
