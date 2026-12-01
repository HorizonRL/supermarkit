package com.supermarkit.app.ui

import com.supermarkit.app.data.VoiceInboxProcessor
import com.supermarkit.app.data.observeAllTrips
import com.supermarkit.app.domain.Spending
import com.supermarkit.app.data.WebImageSearchService
import com.supermarkit.app.data.memory.InMemoryAuth
import com.supermarkit.app.data.memory.InMemoryContainer
import com.supermarkit.app.data.memory.InMemoryShoppingRepository
import com.supermarkit.app.model.AppUser
import com.supermarkit.app.model.Category
import com.supermarkit.app.model.ItemState
import com.supermarkit.app.model.QtyUnit
import com.supermarkit.app.model.SessionState
import com.supermarkit.app.model.Store
import com.supermarkit.app.ui.list.ListEditorViewModel
import com.supermarkit.app.ui.session.SessionViewModel
import com.supermarkit.app.ui.signin.emulatorGoogleToken
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class ViewModelTest {
  private val alice = AppUser("u1", "alice@example.com", "Alice")
  private val bob = AppUser("u2", "bob@example.com", "Bob")
  private lateinit var c: InMemoryContainer

  @Before fun setUp() {
    Dispatchers.setMain(UnconfinedTestDispatcher())
    c = InMemoryContainer(auth = InMemoryAuth(alice))
  }

  @After fun tearDown() = Dispatchers.resetMain()

  @Test fun quickAddResolvesTypesAndMergesDuplicates() = runTest {
    val listId = c.repo.createList("Weekly", "🛒")
    val vm = ListEditorViewModel(c, listId, hebrewUi = false)
    vm.input.value = "2 milk\n1.5 kg tomatoes, bread"
    val r = vm.submitInput()
    assertEquals(listOf("Milk", "Tomatoes", "Bread"), r.names)
    assertEquals("", vm.input.value)
    val items = vm.items.value.associateBy { it.name }
    assertEquals(Category.DAIRY, items["Milk"]!!.category)
    assertEquals(2.0, items["Milk"]!!.quantity, 0.0)
    assertEquals(QtyUnit.KG, items["Tomatoes"]!!.unit)
    assertEquals(Category.BAKERY, items["Bread"]!!.category)

    vm.input.value = "milk"
    val again = vm.submitInput()
    assertEquals(listOf("Milk"), again.merged)
    assertEquals(3.0, vm.items.value.first { it.name == "Milk" }.quantity, 0.0)
    assertEquals(3, c.repo.observeList(listId).first()!!.itemCount)
  }

  @Test fun duplicateCopiesItemsIntoAnUnsharedList() = runTest {
    val listId = c.repo.createList("Weekly", "🥦")
    val vm = ListEditorViewModel(c, listId, false)
    vm.input.value = "2 milk, 1.5 kg tomatoes"
    vm.submitInput()
    vm.share("bob@example.com")

    val copyId = vm.duplicate { "$it (copy)" }
    val copy = c.repo.observeList(copyId).first()!!
    assertEquals("Weekly (copy)", copy.name)
    assertEquals("🥦", copy.emoji)
    assertEquals(listOf("alice@example.com"), copy.memberEmails)
    assertEquals(2, copy.itemCount)
    val items = c.repo.observeItems(copyId).first().associateBy { it.name }
    assertEquals(setOf("Milk", "Tomatoes"), items.keys)
    assertEquals(1.5, items["Tomatoes"]!!.quantity, 0.0)
    assertEquals(QtyUnit.KG, items["Tomatoes"]!!.unit)
    // The original is untouched.
    assertEquals(2, c.repo.observeItems(listId).first().size)
    assertEquals(2, c.repo.observeLists().first().size)
  }

  @Test fun stopwatchIsSharedAndLoggedWithTheTrip() = runTest {
    val listId = c.repo.createList("L", "🛒")
    val vm = ListEditorViewModel(c, listId, false)
    vm.input.value = "milk"
    vm.submitInput()
    val sessionId = vm.startSession(null)
    val session = { runBlocking { c.repo.observeSession(listId, sessionId).first()!! } }
    assertNull(session().shoppingStartedAt)

    c.repo.setSessionState(listId, sessionId, SessionState.SHOPPING)
    assertTrue("running", session().shoppingStartedAt != null)
    c.repo.setSessionState(listId, sessionId, SessionState.PREPARE)
    val paused = session()
    assertNull(paused.shoppingStartedAt)
    assertTrue(paused.shoppingElapsedMs > 0)

    c.repo.setSessionState(listId, sessionId, SessionState.SHOPPING)
    c.repo.finishSession(listId, sessionId, 10.0, 1, 0, 1, emptyList())
    val logged = c.repo.observeHistory(listId).first().single()
    assertNull(logged.shoppingStartedAt)
    assertTrue(logged.shoppingElapsedMs > paused.shoppingElapsedMs)
  }

  @Test fun voiceInboxBecomesItemsExactlyOnce() = runTest {
    val listId = c.repo.createList("Home", "🏠")
    c.repo.setVoiceListId(listId)
    assertEquals(listId, c.repo.observeVoiceListId().first())
    val vm = ListEditorViewModel(c, listId, false)
    vm.input.value = "milk"
    vm.submitInput()

    val b = c.backend
    val e1 = b.pushInbox(listId, "2 Milk")
    b.pushInbox(listId, "1.5 kg tomatoes")
    b.pushInbox(listId, "חלב")
    b.pushInbox(listId, "   ")

    val p = VoiceInboxProcessor(c.repo)
    val entries = c.repo.observeInbox(listId).first()
    assertEquals(4, entries.size)
    val results = entries.map { p.process(listId, it) }
    assertEquals(listOf("Milk"), results[0])
    // A second device processing the same entry gets nothing.
    assertNull(VoiceInboxProcessor(c.repo).process(listId, entries.first { it.id == e1 }))
    assertTrue(c.repo.observeInbox(listId).first().isEmpty())

    val items = c.repo.observeItems(listId).first().associateBy { it.name }
    assertEquals(2.0, items["Milk"]!!.quantity, 0.0) // merged into the existing milk row, not a duplicate
    assertEquals(QtyUnit.KG, items["Tomatoes"]!!.unit)
    assertEquals(Category.PRODUCE, items["Tomatoes"]!!.category)
    assertEquals(Category.DAIRY, items["חלב"]!!.category)
    assertEquals(3, items.size)

    c.repo.setVoiceListId(null)
    assertNull(c.repo.observeVoiceListId().first())
  }

  @Test fun suggestionTapKeepsTypedAmount() = runTest {
    val listId = c.repo.createList("L", "🛒")
    val vm = ListEditorViewModel(c, listId, hebrewUi = false)
    vm.input.value = "3 ban"
    val s = vm.suggestions.value.first()
    assertEquals("Bananas", s.name)
    vm.addSuggestion(s)
    val item = vm.items.value.single()
    assertEquals("Bananas", item.name)
    assertEquals(3.0, item.quantity, 0.0)
    assertEquals(Category.PRODUCE, item.category)
  }

  @Test fun historyIsRememberedAcrossLists() = runTest {
    val l1 = c.repo.createList("A", "🛒")
    val vm1 = ListEditorViewModel(c, l1, false)
    vm1.input.value = "Hummus Achla"
    vm1.submitInput()
    val item = vm1.items.value.single()
    vm1.saveItem(item.copy(category = Category.PANTRY, picture = "https://img/h.jpg"))

    val l2 = c.repo.createList("B", "🛒")
    val vm2 = ListEditorViewModel(c, l2, false)
    val usual = vm2.suggestions.value
    assertEquals("Hummus Achla", usual.first().name)
    vm2.addSuggestion(usual.first())
    val added = vm2.items.value.single()
    assertEquals(Category.PANTRY, added.category)
    assertEquals("https://img/h.jpg", added.picture)
  }

  @Test fun noNeedItemsStayOnTheListButAreLeftOutOfTheTrip() = runTest {
    val listId = c.repo.createList("Household", "🏠")
    val vm = ListEditorViewModel(c, listId, hebrewUi = false)
    vm.input.value = "2 milk, bread"
    vm.submitInput()
    val milk = vm.items.value.first { it.name == "Milk" }
    vm.setNoNeed(milk, true)
    assertTrue(vm.items.value.first { it.name == "Milk" }.noNeed)
    assertEquals(2, vm.items.value.size)

    val sessionId = vm.startSession(null)
    val sess = SessionViewModel(c, listId, sessionId)
    assertEquals(listOf("Bread"), sess.items.value.map { it.name })
    assertEquals(1, sess.ui.value.progress.total)

    // Adding it again makes it needed, with the newly typed amount.
    vm.input.value = "3 milk"
    assertEquals(listOf("Milk"), vm.submitInput().merged)
    val back = vm.items.value.first { it.name == "Milk" }
    assertTrue(!back.noNeed)
    assertEquals(3.0, back.quantity, 0.0)
    assertEquals(listOf("Bread", "Milk"), sess.items.value.map { it.name }.sorted())
  }

  @Test fun sharingAndLiveSessionBetweenTwoUsers() = runTest {
    // Alice creates and shares the list.
    val listId = c.repo.createList("Shared", "🛒")
    val vmA = ListEditorViewModel(c, listId, false)
    vmA.input.value = "milk, bread, apples"
    vmA.submitInput()
    assertTrue(vmA.share("Bob@Example.com"))
    assertTrue(!vmA.share("not-an-email"))

    // Bob, on the same backend, sees the list.
    val bobAuth = InMemoryAuth(bob)
    val bobRepo = InMemoryShoppingRepository(c.backend, bobAuth)
    assertEquals(listOf("Shared"), bobRepo.observeLists().first().map { it.name })

    // Alice starts a session at a store; Bob follows it.
    val store = Store(c.repo.saveStore(Store(name = "Shufersal", categoryOrder = listOf("bakery", "produce", "dairy"))), "Shufersal",
      listOf("bakery", "produce", "dairy"))
    val sessionId = vmA.startSession(store)
    assertEquals(sessionId, bobRepo.observeList(listId).first()!!.activeSessionId)
    // Starting again joins the same session.
    assertEquals(sessionId, bobRepo.startSession(listId, null))

    val sessA = SessionViewModel(c, listId, sessionId)
    assertEquals(SessionState.PREPARE, sessA.ui.value.session!!.state)
    assertEquals(listOf(Category.BAKERY, Category.PRODUCE, Category.DAIRY), sessA.ui.value.groups.map { it.category })
    val milk = sessA.items.value.first { it.name == "Milk" }
    assertTrue("can't mark while preparing", !sessA.tap(milk))

    sessA.startShopping()
    assertTrue(sessA.tap(milk))
    val bread = sessA.items.value.first { it.name == "Bread" }
    sessA.toggleNotFound(bread)

    val bobSees = bobRepo.observeSession(listId, sessionId).first()!!
    assertEquals(SessionState.SHOPPING, bobSees.state)
    assertEquals(ItemState.PICKED, bobSees.stateOf(milk.id))
    assertEquals(ItemState.NOT_FOUND, bobSees.stateOf(bread.id))

    // Filters and hide-picked.
    sessA.query.value = "app"
    assertEquals(listOf("Apples"), sessA.ui.value.groups.flatMap { it.items }.map { it.name })
    sessA.query.value = ""
    sessA.toggleCategory(Category.DAIRY)
    assertEquals(listOf("Milk"), sessA.ui.value.groups.flatMap { it.items }.map { it.name })
    sessA.toggleCategory(Category.DAIRY)
    c.settings.setHidePicked(true)
    assertTrue(sessA.ui.value.groups.flatMap { it.items }.none { it.name == "Milk" })
    assertEquals(1, sessA.ui.value.hiddenPicked)

    // Finish and log with price, removing picked items.
    sessA.finish(price = 87.5, removePicked = true)
    val history = bobRepo.observeHistory(listId).first()
    assertEquals(1, history.size)
    assertEquals(87.5, history.single().price!!, 0.0)
    assertEquals(1, history.single().pickedCount)
    assertEquals(1, history.single().notFoundCount)
    assertEquals(3, history.single().totalCount)
    assertEquals("Shufersal", history.single().storeName)
    val listAfter = bobRepo.observeList(listId).first()!!
    assertNull(listAfter.activeSessionId)
    assertEquals(2, listAfter.itemCount)
    assertTrue(bobRepo.observeItems(listId).first().none { it.name == "Milk" })
  }

  @Test fun memberCanLeaveAndOwnerCanDelete() = runTest {
    val listId = c.repo.createList("X", "🛒")
    c.repo.shareList(listId, bob.email)
    val bobRepo = InMemoryShoppingRepository(c.backend, InMemoryAuth(bob))
    bobRepo.leaveList(listId)
    assertTrue(bobRepo.observeLists().first().isEmpty())
    c.repo.deleteList(listId)
    assertTrue(c.repo.observeLists().first().isEmpty())
  }

  @Test fun emulatorTokenRoundTrip() {
    val t = emulatorGoogleToken("Dana Levi", "Dana@Example.com")
    val u = InMemoryAuth.parseTestToken(t)
    assertEquals("dana@example.com", u.email)
    assertEquals("Dana Levi", u.displayName)
  }

  @Test fun parsesImageSearchResponses() {
    val wiki = """{"query":{"pages":{"1":{"index":2,"imageinfo":[{"url":"https://u/b.jpg","thumburl":"https://u/b_t.jpg"}]},
      "2":{"index":1,"imageinfo":[{"url":"https://u/a.png","thumburl":"https://u/a_t.png"}]},
      "3":{"index":3,"imageinfo":[{"url":"https://u/c.pdf","thumburl":"https://u/c.jpg"}]}}}}"""
    assertEquals(listOf("https://u/a_t.png", "https://u/b_t.jpg"), WebImageSearchService.parseWikimedia(wiki).map { it.thumbUrl })
    val off = """{"products":[{"image_front_small_url":"https://o/1.jpg","image_front_url":"https://o/1f.jpg"},{"product_name":"x"}]}"""
    assertEquals(listOf("https://o/1.jpg"), WebImageSearchService.parseOpenFoodFacts(off).map { it.thumbUrl })
    assertEquals(listOf(1, 10, 2, 3), WebImageSearchService.interleave(listOf(1, 2, 3), listOf(10)))
  }

  @Test fun allTripsCombineEveryListAndFollowMembership() = runTest {
    val home = c.repo.createList("Home", "🏠")
    val bobRepo = InMemoryShoppingRepository(c.backend, InMemoryAuth(bob))
    val bobs = bobRepo.createList("Bob's", "🍷")
    bobRepo.shareList(bobs, alice.email)
    suspend fun finish(r: InMemoryShoppingRepository, listId: String, price: Double?): String {
      val s = r.startSession(listId, null)
      r.setSessionState(listId, s, SessionState.SHOPPING)
      r.finishSession(listId, s, price, 0, 0, 0, emptyList())
      return s
    }
    val repo = c.repo as InMemoryShoppingRepository
    val t1 = finish(repo, home, 40.0)
    val t2 = finish(bobRepo, bobs, 60.0)
    val t3 = finish(repo, home, null)

    val trips = c.repo.observeAllTrips().first()
    assertEquals(listOf(t3, t2, t1), trips.map { it.session.id })
    assertEquals(listOf("Home", "Bob's", "Home"), trips.map { it.listName })
    assertEquals("Bob", trips[1].session.startedByName)
    assertEquals(100.0, Spending.summary(trips).total, 1e-9)

    // An item change must not drop or duplicate anything; leaving a list removes its trips.
    c.repo.addItem(home, com.supermarkit.app.model.GroceryItem(name = "Milk"))
    assertEquals(3, c.repo.observeAllTrips().first().size)
    c.repo.leaveList(bobs)
    assertEquals(listOf(t3, t1), c.repo.observeAllTrips().first().map { it.session.id })
  }
}
