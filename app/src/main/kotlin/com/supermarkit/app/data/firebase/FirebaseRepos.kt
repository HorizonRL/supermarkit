package com.supermarkit.app.data.firebase

import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FieldPath
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.ListenerRegistration
import com.google.firebase.firestore.Query
import com.google.firebase.firestore.SetOptions
import com.google.firebase.firestore.Source
import com.supermarkit.app.data.AuthRepository
import com.supermarkit.app.data.ShoppingRepository
import com.supermarkit.app.data.normalizeEmail
import com.supermarkit.app.domain.Catalog
import com.supermarkit.app.domain.SessionLogic
import com.supermarkit.app.model.AppUser
import com.supermarkit.app.model.Category
import com.supermarkit.app.model.FrequentItem
import com.supermarkit.app.model.GroceryItem
import com.supermarkit.app.model.InboxEntry
import com.supermarkit.app.model.ItemState
import com.supermarkit.app.model.QtyUnit
import com.supermarkit.app.model.SessionState
import com.supermarkit.app.model.ShoppingList
import com.supermarkit.app.model.ShoppingSession
import com.supermarkit.app.model.Store
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withTimeout

class FirebaseAuthRepository(private val auth: FirebaseAuth) : AuthRepository {
  private val user = MutableStateFlow(auth.currentUser?.toAppUser())
  override val currentUser: StateFlow<AppUser?> = user.asStateFlow()

  init {
    auth.addAuthStateListener { user.value = it.currentUser?.toAppUser() }
  }

  override suspend fun signInWithGoogleIdToken(idToken: String) {
    val result = auth.signInWithCredential(GoogleAuthProvider.getCredential(idToken, null)).await()
    user.value = result.user?.toAppUser()
  }

  override fun signOut() {
    auth.signOut()
    user.value = null
  }

  private fun com.google.firebase.auth.FirebaseUser.toAppUser(): AppUser {
    val mail = email ?: providerData.firstNotNullOfOrNull { it.email } ?: ""
    val name = displayName?.takeIf { it.isNotBlank() }
      ?: providerData.firstNotNullOfOrNull { it.displayName?.takeIf { n -> n.isNotBlank() } }
      ?: mail.substringBefore('@')
    return AppUser(uid, mail, name, photoUrl?.toString())
  }
}

/**
 * Firestore layout:
 *  lists/{listId}                      name, emoji, ownerId, memberEmails[], memberNames{}, itemCount, activeSessionId
 *  lists/{listId}/items/{itemId}       name, category, quantity, unit, picture
 *  lists/{listId}/sessions/{sessionId} state, store, categoryOrder, itemStates{itemId: state}, price...
 *  users/{uid}/stores/{storeId}        name, categoryOrder
 *  users/{uid}/frequent/{key}          name, category, unit, picture, count
 */
@OptIn(ExperimentalCoroutinesApi::class)
class FirestoreShoppingRepository(
  private val db: FirebaseFirestore,
  private val auth: AuthRepository,
) : ShoppingRepository {

  private fun me(): AppUser = auth.currentUser.value ?: error("Not signed in")
  private fun lists() = db.collection("lists")
  private fun items(listId: String) = lists().document(listId).collection("items")
  private fun sessions(listId: String) = lists().document(listId).collection("sessions")
  private fun userDoc() = db.collection("users").document(me().uid)
  private fun now() = System.currentTimeMillis()

  private fun <T> queryFlow(query: () -> Query, map: (DocumentSnapshot) -> T?): Flow<List<T>> = callbackFlow {
    val reg: ListenerRegistration = query().addSnapshotListener { snap, err ->
      if (err != null) { trySend(emptyList()); return@addSnapshotListener }
      if (snap != null) trySend(snap.documents.mapNotNull(map))
    }
    awaitClose { reg.remove() }
  }

  private fun <T> docFlow(path: () -> com.google.firebase.firestore.DocumentReference, map: (DocumentSnapshot) -> T?): Flow<T?> =
    callbackFlow {
      val reg = path().addSnapshotListener { snap, err ->
        if (err != null) { trySend(null); return@addSnapshotListener }
        trySend(snap?.takeIf { it.exists() }?.let(map))
      }
      awaitClose { reg.remove() }
    }

  private fun <T> perUser(block: (AppUser) -> Flow<T>, empty: T): Flow<T> =
    auth.currentUser.flatMapLatest { u -> if (u == null) flowOf(empty) else block(u) }

  // ---------- Lists ----------
  override fun observeLists(): Flow<List<ShoppingList>> = perUser({ u ->
    queryFlow({ lists().whereArrayContains("memberEmails", normalizeEmail(u.email)) }, ::toList)
  }, emptyList())

  override fun observeList(listId: String): Flow<ShoppingList?> = docFlow({ lists().document(listId) }, ::toList)

  override suspend fun createList(name: String, emoji: String): String {
    val u = me()
    val email = normalizeEmail(u.email)
    val ref = lists().document()
    val t = now()
    ref.set(
      mapOf(
        "name" to name, "emoji" to emoji, "ownerId" to u.uid, "ownerEmail" to email,
        "memberEmails" to listOf(email), "memberNames" to mapOf(email to u.displayName),
        "itemCount" to 0, "activeSessionId" to null, "createdAt" to t, "updatedAt" to t,
      )
    ).awaitOrQueue()
    return ref.id
  }

  override suspend fun duplicateList(listId: String, name: String): String {
    val source = lists().document(listId).get().await()
    val emoji = source.getString("emoji") ?: "🛒"
    val sourceItems = items(listId).get().await().documents
    // Two writes: the rules check item access against the list as it was before a batch commits.
    val newId = createList(name, emoji)
    if (sourceItems.isNotEmpty()) {
      val u = me()
      val t = now()
      val batch = db.batch()
      sourceItems.forEach { doc ->
        val data = HashMap(doc.data.orEmpty())
        data["addedBy"] = u.displayName
        data["createdAt"] = t
        batch.set(items(newId).document(), data)
      }
      batch.update(lists().document(newId), mapOf("itemCount" to sourceItems.size, "updatedAt" to t))
      batch.commit().awaitOrQueue()
    }
    return newId
  }

  override suspend fun renameList(listId: String, name: String, emoji: String) {
    lists().document(listId).update(mapOf("name" to name, "emoji" to emoji, "updatedAt" to now())).awaitOrQueue()
  }

  override suspend fun deleteList(listId: String) {
    val batch = db.batch()
    items(listId).get().await().documents.forEach { batch.delete(it.reference) }
    sessions(listId).get().await().documents.forEach { batch.delete(it.reference) }
    batch.delete(lists().document(listId))
    batch.commit().await()
  }

  override suspend fun leaveList(listId: String) {
    val email = normalizeEmail(me().email)
    lists().document(listId).update(
      FieldPath.of("memberEmails"), FieldValue.arrayRemove(email),
      FieldPath.of("memberNames", email), FieldValue.delete(),
    ).await()
  }

  override suspend fun shareList(listId: String, email: String) {
    lists().document(listId).update(
      mapOf("memberEmails" to FieldValue.arrayUnion(normalizeEmail(email)), "updatedAt" to now())
    ).awaitOrQueue()
  }

  override suspend fun unshareList(listId: String, email: String) {
    val e = normalizeEmail(email)
    lists().document(listId).update(
      FieldPath.of("memberEmails"), FieldValue.arrayRemove(e),
      FieldPath.of("memberNames", e), FieldValue.delete(),
    ).awaitOrQueue()
  }

  /** Records the signed-in user's display name on a list they were invited to. */
  suspend fun registerMyName(list: ShoppingList) {
    val u = me()
    val e = normalizeEmail(u.email)
    if (list.memberNames[e] == u.displayName) return
    lists().document(list.id).update(FieldPath.of("memberNames", e), u.displayName).awaitOrQueue()
  }

  // ---------- Items ----------
  override fun observeItems(listId: String): Flow<List<GroceryItem>> =
    queryFlow({ items(listId).orderBy("createdAt") }, ::toItem)

  override suspend fun addItem(listId: String, item: GroceryItem): String {
    val u = me()
    val ref = items(listId).document()
    val batch = db.batch()
    batch.set(ref, itemMap(item.copy(addedBy = u.displayName, createdAt = now())))
    batch.update(lists().document(listId), mapOf("itemCount" to FieldValue.increment(1), "updatedAt" to now()))
    val key = frequentKey(item.name)
    if (key.isNotEmpty()) {
      val freq = mutableMapOf<String, Any?>(
        "name" to item.name, "category" to item.category.key, "unit" to item.unit.key,
        "count" to FieldValue.increment(1), "lastUsed" to now(),
      )
      if (item.picture != null) freq["picture"] = item.picture
      batch.set(userDoc().collection("frequent").document(key), freq, SetOptions.merge())
    }
    batch.commit().awaitOrQueue()
    return ref.id
  }

  override suspend fun updateItem(listId: String, item: GroceryItem) {
    val batch = db.batch()
    batch.set(items(listId).document(item.id), itemMap(item))
    batch.update(lists().document(listId), "updatedAt", now())
    val key = frequentKey(item.name)
    if (key.isNotEmpty()) {
      val freq = mutableMapOf<String, Any?>("name" to item.name, "category" to item.category.key, "unit" to item.unit.key)
      if (item.picture != null) freq["picture"] = item.picture
      batch.set(userDoc().collection("frequent").document(key), freq, SetOptions.merge())
    }
    batch.commit().awaitOrQueue()
  }

  override suspend fun deleteItem(listId: String, itemId: String) {
    val batch = db.batch()
    batch.delete(items(listId).document(itemId))
    batch.update(lists().document(listId), mapOf("itemCount" to FieldValue.increment(-1), "updatedAt" to now()))
    batch.commit().awaitOrQueue()
  }

  // ---------- Sessions ----------
  override fun observeSession(listId: String, sessionId: String): Flow<ShoppingSession?> =
    docFlow({ sessions(listId).document(sessionId) }) { toSession(listId, it) }

  override fun observeHistory(listId: String): Flow<List<ShoppingSession>> =
    queryFlow({ sessions(listId).whereEqualTo("state", SessionState.FINISHED.name) }) { toSession(listId, it) }

  override suspend fun startSession(listId: String, store: Store?): String {
    val u = me()
    val listRef = lists().document(listId)
    return db.runTransaction { tx ->
      val list = tx.get(listRef)
      val active = list.getString("activeSessionId")
      if (active != null) {
        val s = tx.get(sessions(listId).document(active))
        if (s.exists() && s.getString("state") != SessionState.FINISHED.name) return@runTransaction active
      }
      val ref = sessions(listId).document()
      tx.set(
        ref,
        mapOf(
          "listId" to listId, "state" to SessionState.PREPARE.name,
          "storeId" to store?.id, "storeName" to store?.name,
          "categoryOrder" to (store?.categoryOrder ?: Category.defaultOrder),
          "itemStates" to emptyMap<String, String>(),
          "startedBy" to u.uid, "startedByName" to u.displayName, "startedAt" to now(),
        ),
      )
      tx.update(listRef, mapOf("activeSessionId" to ref.id, "updatedAt" to now()))
      ref.id
    }.await()
  }

  /** The session as this device last saw it; the cache keeps this working offline. */
  private suspend fun currentSession(listId: String, sessionId: String): ShoppingSession? {
    val ref = sessions(listId).document(sessionId)
    val snap = runCatching { ref.get(Source.CACHE).await() }.getOrNull()
      ?: runCatching { withTimeout(4_000) { ref.get().await() } }.getOrNull()
    return snap?.takeIf { it.exists() }?.let { toSession(listId, it) }
  }

  private fun stopwatchFields(s: ShoppingSession?, state: SessionState): Map<String, Any?> {
    val w = SessionLogic.stopwatchAfter(s ?: ShoppingSession(), state, now())
    return mapOf("shoppingStartedAt" to w.startedAt, "shoppingElapsedMs" to w.elapsedMs)
  }

  override suspend fun setSessionState(listId: String, sessionId: String, state: SessionState) {
    val timer = stopwatchFields(currentSession(listId, sessionId), state)
    sessions(listId).document(sessionId).update(mapOf("state" to state.name) + timer).awaitOrQueue()
  }

  override suspend fun changeSessionStore(listId: String, sessionId: String, store: Store?) {
    sessions(listId).document(sessionId).update(
      mapOf(
        "storeId" to store?.id, "storeName" to store?.name,
        "categoryOrder" to (store?.categoryOrder ?: Category.defaultOrder),
      )
    ).awaitOrQueue()
  }

  override suspend fun setItemState(listId: String, sessionId: String, itemId: String, state: ItemState) {
    sessions(listId).document(sessionId).update(FieldPath.of("itemStates", itemId), state.name).awaitOrQueue()
  }

  override suspend fun finishSession(
    listId: String, sessionId: String, price: Double?, picked: Int, notFound: Int, total: Int,
    removePickedItemIds: List<String>,
  ) {
    val timer = stopwatchFields(currentSession(listId, sessionId), SessionState.FINISHED)
    val batch = db.batch()
    batch.update(
      sessions(listId).document(sessionId),
      mapOf(
        "state" to SessionState.FINISHED.name, "price" to price, "finishedAt" to now(),
        "pickedCount" to picked, "notFoundCount" to notFound, "totalCount" to total,
      ) + timer,
    )
    removePickedItemIds.forEach { batch.delete(items(listId).document(it)) }
    batch.update(
      lists().document(listId),
      mapOf(
        "activeSessionId" to null, "updatedAt" to now(),
        "itemCount" to FieldValue.increment(-removePickedItemIds.size.toLong()),
      ),
    )
    batch.commit().awaitOrQueue()
  }

  override suspend fun cancelSession(listId: String, sessionId: String) {
    val batch = db.batch()
    batch.delete(sessions(listId).document(sessionId))
    batch.update(lists().document(listId), mapOf("activeSessionId" to null, "updatedAt" to now()))
    batch.commit().awaitOrQueue()
  }

  // ---------- Stores ----------
  override fun observeStores(): Flow<List<Store>> = perUser({ u ->
    queryFlow({ db.collection("users").document(u.uid).collection("stores").orderBy("name") }) { d ->
      Store(d.id, d.getString("name") ?: "", strings(d.get("categoryOrder")).ifEmpty { Category.defaultOrder })
    }
  }, emptyList())

  override suspend fun saveStore(store: Store): String {
    val col = userDoc().collection("stores")
    val ref = if (store.id.isEmpty()) col.document() else col.document(store.id)
    ref.set(mapOf("name" to store.name, "categoryOrder" to store.categoryOrder)).awaitOrQueue()
    return ref.id
  }

  override suspend fun deleteStore(storeId: String) {
    userDoc().collection("stores").document(storeId).delete().awaitOrQueue()
  }

  // ---------- Voice inbox ----------
  private fun inbox(listId: String) = lists().document(listId).collection("inbox")
  /** Keyed by email so the Keep bridge can find it from its config alone. */
  private fun voiceDoc(email: String) = db.collection("voiceSettings").document(normalizeEmail(email))

  /** Unlike the UI flows, this one fails on errors (e.g. a brand-new list not yet on the server) so callers can retry. */
  override fun observeInbox(listId: String): Flow<List<InboxEntry>> = callbackFlow {
    val reg = inbox(listId).addSnapshotListener { snap, err ->
      if (err != null) { close(err); return@addSnapshotListener }
      if (snap != null) trySend(snap.documents.map { d ->
        InboxEntry(d.id, d.getString("text") ?: "", d.getString("source") ?: "", d.getLong("createdAt") ?: 0L)
      })
    }
    awaitClose { reg.remove() }
  }

  override suspend fun claimInboxEntry(listId: String, entryId: String): Boolean {
    val ref = inbox(listId).document(entryId)
    return db.runTransaction { tx ->
      if (!tx.get(ref).exists()) return@runTransaction false
      tx.delete(ref)
      true
    }.await()
  }

  override fun observeVoiceListId(): Flow<String?> = perUser({ u ->
    docFlow({ voiceDoc(u.email) }) { it.getString("listId") }
  }, null)

  override suspend fun setVoiceListId(listId: String?) {
    voiceDoc(me().email).set(mapOf("listId" to listId, "updatedAt" to now())).awaitOrQueue()
  }

  override fun observeFrequentItems(): Flow<List<FrequentItem>> = perUser({ u ->
    queryFlow({
      db.collection("users").document(u.uid).collection("frequent")
        .orderBy("count", Query.Direction.DESCENDING).limit(60)
    }) { d ->
      FrequentItem(
        name = d.getString("name") ?: return@queryFlow null,
        category = Category.fromKey(d.getString("category")),
        unit = QtyUnit.fromKey(d.getString("unit")),
        picture = d.getString("picture"),
        count = (d.getLong("count") ?: 1L).toInt(),
      )
    }
  }, emptyList())

  // ---------- Mapping ----------
  private fun itemMap(i: GroceryItem) = mapOf(
    "name" to i.name, "nameLower" to i.name.lowercase(), "category" to i.category.key,
    "quantity" to i.quantity, "unit" to i.unit.key, "picture" to i.picture,
    "addedBy" to i.addedBy, "createdAt" to i.createdAt, "noNeed" to i.noNeed,
  )

  private fun frequentKey(name: String) =
    Catalog.normalize(name).replace(Regex("[/.#\\[\\]$]"), "_").take(100)

  companion object {
    @Suppress("UNCHECKED_CAST")
    fun strings(v: Any?): List<String> = (v as? List<*>)?.filterIsInstance<String>() ?: emptyList()

    fun toList(d: DocumentSnapshot) = ShoppingList(
      id = d.id,
      name = d.getString("name") ?: "",
      emoji = d.getString("emoji") ?: "🛒",
      ownerId = d.getString("ownerId") ?: "",
      ownerEmail = d.getString("ownerEmail") ?: "",
      memberEmails = strings(d.get("memberEmails")),
      memberNames = (d.get("memberNames") as? Map<*, *>)?.entries
        ?.mapNotNull { (k, v) -> if (k is String && v is String) k to v else null }?.toMap() ?: emptyMap(),
      itemCount = (d.getLong("itemCount") ?: 0L).toInt().coerceAtLeast(0),
      activeSessionId = d.getString("activeSessionId"),
      createdAt = d.getLong("createdAt") ?: 0L,
      updatedAt = d.getLong("updatedAt") ?: 0L,
    )

    fun toItem(d: DocumentSnapshot) = GroceryItem(
      id = d.id,
      name = d.getString("name") ?: "",
      category = Category.fromKey(d.getString("category")),
      quantity = d.getDouble("quantity") ?: 1.0,
      unit = QtyUnit.fromKey(d.getString("unit")),
      picture = d.getString("picture"),
      addedBy = d.getString("addedBy") ?: "",
      createdAt = d.getLong("createdAt") ?: 0L,
      noNeed = d.getBoolean("noNeed") ?: false,
    )

    fun toSession(listId: String, d: DocumentSnapshot) = ShoppingSession(
      id = d.id,
      listId = listId,
      state = runCatching { SessionState.valueOf(d.getString("state") ?: "") }.getOrDefault(SessionState.PREPARE),
      storeId = d.getString("storeId"),
      storeName = d.getString("storeName"),
      categoryOrder = strings(d.get("categoryOrder")).ifEmpty { Category.defaultOrder },
      itemStates = (d.get("itemStates") as? Map<*, *>)?.entries?.mapNotNull { (k, v) ->
        val st = runCatching { ItemState.valueOf(v as String) }.getOrNull()
        if (k is String && st != null) k to st else null
      }?.toMap() ?: emptyMap(),
      startedBy = d.getString("startedBy") ?: "",
      startedByName = d.getString("startedByName") ?: "",
      startedAt = d.getLong("startedAt") ?: 0L,
      finishedAt = d.getLong("finishedAt"),
      price = d.getDouble("price"),
      pickedCount = (d.getLong("pickedCount") ?: 0L).toInt(),
      notFoundCount = (d.getLong("notFoundCount") ?: 0L).toInt(),
      totalCount = (d.getLong("totalCount") ?: 0L).toInt(),
      shoppingStartedAt = d.getLong("shoppingStartedAt"),
      shoppingElapsedMs = d.getLong("shoppingElapsedMs") ?: 0L,
    )
  }
}

/**
 * Firestore applies writes locally immediately and syncs when online. Waiting for the server ack
 * would freeze the UI offline, so we wait briefly and otherwise let the write sync in the background.
 */
private suspend fun com.google.android.gms.tasks.Task<*>.awaitOrQueue() {
  kotlinx.coroutines.withTimeoutOrNull(4000) { await() }
}
