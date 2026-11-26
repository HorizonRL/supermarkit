package com.supermarkit.app

import kotlinx.coroutines.launch
import com.supermarkit.app.data.VoiceInboxProcessor
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreSettings
import com.google.firebase.firestore.MemoryCacheSettings
import com.supermarkit.app.data.FirebaseContainer
import com.supermarkit.app.data.firebase.FirebaseAuthRepository
import com.supermarkit.app.data.firebase.FirestoreShoppingRepository
import com.supermarkit.app.model.Category
import com.supermarkit.app.model.GroceryItem
import com.supermarkit.app.model.ItemState
import com.supermarkit.app.model.QtyUnit
import com.supermarkit.app.model.SessionState
import com.supermarkit.app.model.Store
import com.supermarkit.app.ui.signin.emulatorGoogleToken
import java.net.HttpURLConnection
import java.net.URL
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/**
 * End-to-end test of the real Firestore repository against the local Firebase Emulator Suite
 * (`firebase emulators:start`), including security rules and real-time propagation between two users.
 */
@RunWith(AndroidJUnit4::class)
class FirestoreIntegrationTest {
  private val host = BuildConfig.EMULATOR_HOST
  private val project = BuildConfig.FIREBASE_PROJECT_ID

  private class User(val auth: FirebaseAuthRepository, val repo: FirestoreShoppingRepository)

  private fun http(method: String, url: String) {
    var last: Exception? = null
    repeat(4) { attempt ->
      try {
        val c = URL(url).openConnection() as HttpURLConnection
        c.requestMethod = method
        c.connectTimeout = 5000
        c.readTimeout = 30000
        val code = c.responseCode
        c.disconnect()
        if (code in 200..299) return
        last = IllegalStateException("$method $url -> $code")
      } catch (e: Exception) { last = e }
      Thread.sleep(1000L * (attempt + 1))
    }
    throw last!!
  }

  private fun user(name: String): User {
    val ctx = InstrumentationRegistry.getInstrumentation().targetContext
    val app = FirebaseApp.getApps(ctx).firstOrNull { it.name == name }
      ?: FirebaseApp.initializeApp(ctx, FirebaseContainer.options(), name)
    val auth = FirebaseAuth.getInstance(app)
    val db = FirebaseFirestore.getInstance(app)
    runCatching {
      auth.useEmulator(host, 9099)
      db.useEmulator(host, 8080)
      db.firestoreSettings = FirebaseFirestoreSettings.Builder()
        .setLocalCacheSettings(MemoryCacheSettings.newBuilder().build()).build()
    }
    val authRepo = FirebaseAuthRepository(auth)
    return User(authRepo, FirestoreShoppingRepository(db, authRepo))
  }

  private suspend fun <T> Flow<T>.await(what: String, predicate: (T) -> Boolean): T =
    try { withTimeout(15_000) { first(predicate) } } catch (e: Exception) { throw AssertionError("Timed out waiting for $what", e) }

  /** Writes a document the way the Keep bridge does: with admin rights ("Bearer owner" bypasses rules in the emulator). */
  private fun adminCreate(collectionPath: String, docId: String, text: String) {
    val c = URL("http://$host:8080/v1/projects/$project/databases/(default)/documents/$collectionPath?documentId=$docId")
      .openConnection() as HttpURLConnection
    c.requestMethod = "POST"
    c.doOutput = true
    c.setRequestProperty("Authorization", "Bearer owner")
    c.setRequestProperty("Content-Type", "application/json")
    val body = org.json.JSONObject().put(
      "fields",
      org.json.JSONObject()
        .put("text", org.json.JSONObject().put("stringValue", text))
        .put("source", org.json.JSONObject().put("stringValue", "google_home"))
        .put("createdAt", org.json.JSONObject().put("integerValue", "1")),
    )
    c.outputStream.use { it.write(body.toString().toByteArray()) }
    check(c.responseCode in 200..299) { "admin create -> ${c.responseCode}" }
    c.disconnect()
  }

  @Test fun voiceItemsFromTheKeepBridge() = runBlocking {
    val alice = user("alice")
    val eve = user("eve")
    alice.auth.signOut(); eve.auth.signOut()
    alice.auth.signInWithGoogleIdToken(emulatorGoogleToken("Alice", "alice@example.com"))
    eve.auth.signInWithGoogleIdToken(emulatorGoogleToken("Eve", "eve@example.com"))

    val listId = alice.repo.createList("Home", "🏠")
    alice.repo.addItem(listId, GroceryItem(name = "Bread", category = Category.BAKERY))
    alice.repo.setVoiceListId(listId)
    assertEquals(listId, alice.repo.observeVoiceListId().await("voice list") { it != null })
    assertNull("voice settings are private", eve.repo.observeVoiceListId().first())
    try { eve.repo.claimInboxEntry(listId, "x"); fail("non-members can't touch the inbox") } catch (_: Exception) {}

    // The bridge drops what was said to Google Home into the inbox; Alice's open app turns it into items.
    adminCreate("lists/$listId/inbox", "keep_1", "2 milk")
    adminCreate("lists/$listId/inbox", "keep_2", "bread")
    val processor = launch { VoiceInboxProcessor(alice.repo).run() }
    val items = alice.repo.observeItems(listId).await("voice items") { l -> l.size == 2 && l.any { it.name == "Milk" } && l.any { it.name == "Bread" && it.quantity == 2.0 } }
    assertEquals(2.0, items.first { it.name == "Milk" }.quantity, 0.0)
    assertEquals(Category.DAIRY, items.first { it.name == "Milk" }.category)
    assertEquals(2.0, items.first { it.name == "Bread" }.quantity, 0.0) // merged, not duplicated
    alice.repo.observeInbox(listId).await("inbox emptied") { it.isEmpty() }
    processor.cancel()

    alice.repo.setVoiceListId(null)
    alice.repo.observeVoiceListId().await("voice list cleared") { it == null }
    Unit
  }

  @Before fun clearEmulators() {
    http("DELETE", "http://$host:8080/emulator/v1/projects/$project/databases/(default)/documents")
    http("DELETE", "http://$host:9099/emulator/v1/projects/$project/accounts")
  }

  @Test fun sharedListAndLiveSessionAcrossTwoUsers() = runBlocking {
    val alice = user("alice")
    val bob = user("bob")
    val eve = user("eve")
    alice.auth.signOut(); bob.auth.signOut(); eve.auth.signOut()
    alice.auth.signInWithGoogleIdToken(emulatorGoogleToken("Alice", "alice@example.com"))
    bob.auth.signInWithGoogleIdToken(emulatorGoogleToken("Bob", "bob@example.com"))
    eve.auth.signInWithGoogleIdToken(emulatorGoogleToken("Eve", "eve@example.com"))
    assertEquals("Alice", alice.auth.currentUser.value!!.displayName)

    // Alice builds a list.
    val listId = alice.repo.createList("Weekly", "🛒")
    val milkId = alice.repo.addItem(listId, GroceryItem(name = "Milk", category = Category.DAIRY, quantity = 2.0))
    val breadId = alice.repo.addItem(listId, GroceryItem(name = "Bread", category = Category.BAKERY))
    alice.repo.addItem(listId, GroceryItem(name = "Tomatoes", category = Category.PRODUCE, quantity = 1.5, unit = QtyUnit.KG,
      picture = "https://example.com/t.jpg"))
    alice.repo.observeList(listId).await("item count") { it?.itemCount == 3 }

    // Not shared yet: Bob sees nothing and security rules block direct reads/writes.
    assertTrue(bob.repo.observeLists().first().isEmpty())
    assertNull(bob.repo.observeList(listId).first())
    try {
      bob.repo.addItem(listId, GroceryItem(name = "Hack"))
      fail("Non-member write should be rejected by rules")
    } catch (_: Exception) { /* expected PERMISSION_DENIED */ }

    // Share with Bob: the list appears for him in real time.
    alice.repo.shareList(listId, "Bob@Example.com")
    val bobLists = bob.repo.observeLists().await("shared list for bob") { l -> l.any { it.id == listId } }
    assertEquals("Weekly", bobLists.single().name)
    assertEquals(3, bob.repo.observeItems(listId).await("bob items") { it.size == 3 }.size)
    bob.repo.registerMyName(bobLists.single())
    alice.repo.observeList(listId).await("bob's name") { it?.memberNames?.get("bob@example.com") == "Bob" }

    // Eve (not invited) still can't see it.
    assertTrue(eve.repo.observeLists().first().isEmpty())

    // Bob edits too; Alice sees it.
    bob.repo.addItem(listId, GroceryItem(name = "Eggs", category = Category.DAIRY))
    alice.repo.observeItems(listId).await("alice sees bob's item") { l -> l.any { it.name == "Eggs" && it.addedBy == "Bob" } }

    // Alice starts a session with a store; Bob follows it live.
    val storeId = alice.repo.saveStore(Store(name = "Shufersal", categoryOrder = listOf("bakery", "produce", "dairy")))
    val store = alice.repo.observeStores().await("store") { s -> s.any { it.id == storeId } }.single()
    assertEquals(listOf("bakery", "produce", "dairy"), store.categoryOrder)
    assertTrue("stores are private", bob.repo.observeStores().first().isEmpty())

    val sessionId = alice.repo.startSession(listId, store)
    val bobList = bob.repo.observeList(listId).await("active session") { it?.activeSessionId == sessionId }
    assertEquals(sessionId, bob.repo.startSession(listId, null)) // joining returns the same trip
    val s0 = bob.repo.observeSession(listId, bobList!!.activeSessionId!!).await("session") { it != null }!!
    assertEquals(SessionState.PREPARE, s0.state)
    assertEquals("Shufersal", s0.storeName)
    assertEquals("Alice", s0.startedByName)

    alice.repo.setSessionState(listId, sessionId, SessionState.SHOPPING)
    assertTrue("stopwatch running for Bob", bob.repo.observeSession(listId, sessionId).await("timer") { it?.shoppingStartedAt != null } != null)
    alice.repo.setItemState(listId, sessionId, milkId, ItemState.PICKED)
    bob.repo.setItemState(listId, sessionId, breadId, ItemState.NOT_FOUND)

    bob.repo.observeSession(listId, sessionId).await("bob sees alice's pick") {
      it?.state == SessionState.SHOPPING && it.stateOf(milkId) == ItemState.PICKED
    }
    alice.repo.observeSession(listId, sessionId).await("alice sees bob's not-found") {
      it?.stateOf(breadId) == ItemState.NOT_FOUND
    }

    // Finish with a price and remove picked items.
    alice.repo.finishSession(listId, sessionId, 123.4, picked = 1, notFound = 1, total = 4, removePickedItemIds = listOf(milkId))
    val history = bob.repo.observeHistory(listId).await("history") { it.size == 1 }
    assertEquals(123.4, history.single().price!!, 0.001)
    assertEquals(SessionState.FINISHED, history.single().state)
    assertEquals(4, history.single().totalCount)
    assertNull("stopwatch stopped", history.single().shoppingStartedAt)
    assertTrue("shopping time logged", history.single().shoppingElapsedMs > 0)
    val after = bob.repo.observeList(listId).await("session cleared") { it != null && it.activeSessionId == null && it.itemCount == 3 }
    assertNull(after!!.activeSessionId)
    assertTrue(bob.repo.observeItems(listId).await("milk removed") { l -> l.none { it.id == milkId } }.size == 3)

    // Remembered items power suggestions.
    assertTrue(alice.repo.observeFrequentItems().await("frequent") { it.size >= 3 }.any { it.name == "Tomatoes" && it.picture != null })

    // A member can duplicate a shared list into a private copy that only they own.
    val copyId = bob.repo.duplicateList(listId, "Weekly (copy)")
    val copy = bob.repo.observeList(copyId).await("copy") { it != null && it.itemCount == 3 }!!
    assertEquals(listOf("bob@example.com"), copy.memberEmails)
    assertEquals(3, bob.repo.observeItems(copyId).await("copy items") { it.size == 3 }.size)
    assertNull("the copy is not shared", alice.repo.observeList(copyId).first())
    bob.repo.deleteList(copyId)

    // Bob can't delete Alice's list but can leave it; Alice can delete it.
    try { bob.repo.deleteList(listId); fail("Only the owner may delete") } catch (_: Exception) {}
    bob.repo.leaveList(listId)
    bob.repo.observeLists().await("bob left") { l -> l.none { it.id == listId } }
    alice.repo.deleteList(listId)
    alice.repo.observeLists().await("deleted") { l -> l.none { it.id == listId } }
    Unit
  }
}
