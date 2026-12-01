package com.supermarkit.app

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeLeft
import androidx.compose.ui.test.swipeRight
import androidx.compose.ui.test.onAllNodesWithText
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.supermarkit.app.data.ImageSuggestion
import com.supermarkit.app.data.memory.FakeImageSearch
import com.supermarkit.app.data.memory.InMemoryAuth
import com.supermarkit.app.data.memory.InMemoryContainer
import com.supermarkit.app.data.memory.InMemoryShoppingRepository
import com.supermarkit.app.model.AppUser
import com.supermarkit.app.model.Category
import com.supermarkit.app.model.GroceryItem
import com.supermarkit.app.model.ItemState
import com.supermarkit.app.model.QtyUnit
import com.supermarkit.app.model.SessionState
import com.supermarkit.app.model.Store
import com.supermarkit.app.model.ThemeMode
import com.supermarkit.app.ui.SuperMarkitRoot
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** UI flow tests running the real screens on top of the in-memory backend. */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class AppFlowTest {
  @get:Rule val rule = createAndroidComposeRule<androidx.activity.ComponentActivity>()

  private val alice = AppUser("u1", "alice@example.com", "Alice")
  private val bob = AppUser("u2", "bob@example.com", "Bob")

  private fun launch(c: InMemoryContainer) {
    rule.setContent { SuperMarkitRoot(c) }
  }

  private fun tag(t: String): SemanticsNodeInteraction = rule.onNodeWithTag(t, useUnmergedTree = true)

  private fun waitTag(t: String, timeout: Long = 5000) =
    rule.waitUntil(timeout) { rule.onAllNodesWithTag(t, useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty() }

  private fun waitGone(t: String, timeout: Long = 5000) =
    rule.waitUntil(timeout) { rule.onAllNodesWithTag(t, useUnmergedTree = true).fetchSemanticsNodes().isEmpty() }

  /** Scrolls the trip list to a row and clicks it (rows may sit under the bottom bar). */
  private fun sessionClick(t: String) {
    tag("session_list").performScrollToNode(hasTestTag(t))
    tag(t).performSemanticsAction(SemanticsActions.OnClick)
    rule.waitForIdle()
  }

  private fun quickAdd(text: String) {
    tag("quick_add_field").performTextInput(text)
    tag("quick_add_field").performImeAction()
    rule.waitForIdle()
  }

  @Test fun signInCreateListAddItemsShopAndLog() {
    val images = FakeImageSearch(listOf(ImageSuggestion("https://example.com/milk.jpg", "https://example.com/milk.jpg", "test")))
    val c = InMemoryContainer(images = images)
    launch(c)

    // Sign in with a (test) Google account.
    tag("google_sign_in").performClick()
    tag("test_name").performTextInput("Alice")
    tag("test_email").performTextInput("alice@example.com")
    tag("test_sign_in_confirm").performClick()
    waitTag("create_first_list")
    assertEquals("alice@example.com", c.auth.currentUser.value!!.email)

    // Create a list straight into the editor.
    tag("create_first_list").performClick()
    tag("new_list_name").performTextInput("Weekly")
    tag("create_list_button").performClick()
    waitTag("quick_add_field")
    waitTag("list_title")
    rule.onNodeWithTag("list_title").assertTextContains("Weekly", substring = true)

    // Quick add: typed amount, multiple items, Hebrew, and duplicate merging.
    quickAdd("2 milk")
    waitTag("item_Milk")
    tag("Milk_qty").assertTextContains("2", substring = true)
    quickAdd("bread, 1.5 kg tomatoes")
    waitTag("item_Tomatoes")
    tag("Tomatoes_qty").assertTextContains("1.5", substring = true)
    quickAdd("milk")
    rule.waitUntil(5000) { runBlocking { itemsOf(c).firstOrNull { it.name == "Milk" }?.quantity == 3.0 } }
    quickAdd("עגבניות שרי")

    // Suggestion chip: typing a prefix offers catalog matches with an amount.
    tag("quick_add_field").performTextInput("3 ban")
    waitTag("suggestion_Bananas")
    tag("suggestion_Bananas").performClick()
    rule.waitUntil(5000) { runBlocking { itemsOf(c).any { it.name == "Bananas" && it.quantity == 3.0 } } }

    // +/- stepper.
    tag("items_list").performScrollToNode(hasTestTag("Bread_plus"))
    tag("Bread_plus").performSemanticsAction(SemanticsActions.OnClick)
    rule.waitUntil(5000) { runBlocking { itemsOf(c).first { it.name == "Bread" }.quantity == 2.0 } }

    val items = runBlocking { itemsOf(c) }.associateBy { it.name }
    assertEquals(Category.DAIRY, items["Milk"]!!.category)
    assertEquals(Category.BAKERY, items["Bread"]!!.category)
    assertEquals(QtyUnit.KG, items["Tomatoes"]!!.unit)
    assertEquals(Category.PRODUCE, items["עגבניות שרי"]!!.category)

    // Edit an item: change type, unit and pick a suggested picture.
    tag("items_list").performScrollToNode(hasTestTag("item_Milk"))
    tag("item_Milk").performSemanticsAction(SemanticsActions.OnClick)
    waitTag("picture_option")
    assertTrue(images.queries.contains("Milk"))
    rule.onAllNodesWithTag("picture_option", useUnmergedTree = true)[0].performClick()
    tag("unit_l").performScrollTo().performClick()
    tag("save_item").performScrollTo().performClick()
    rule.waitUntil(5000) { runBlocking { itemsOf(c).first { it.name == "Milk" }.let { it.unit == QtyUnit.L && it.picture != null } } }

    // Picture via URL on another item.
    tag("items_list").performScrollToNode(hasTestTag("item_Bread"))
    tag("item_Bread").performSemanticsAction(SemanticsActions.OnClick)
    waitTag("image_url")
    tag("image_url").performScrollTo().performClick()
    tag("image_url_field").performTextInput("https://example.com/bread.png")
    tag("image_url_confirm").performClick()
    tag("save_item").performScrollTo().performClick()
    rule.waitUntil(5000) { runBlocking { itemsOf(c).first { it.name == "Bread" }.picture == "https://example.com/bread.png" } }

    // Start a session (default order) -> prepare state.
    waitTag("start_shopping")
    tag("start_shopping").performClick()
    tag("store_option_default").performClick()
    tag("confirm_start_session").performClick()
    waitTag("session_state")
    tag("session_state").assertTextContains("Preparing")

    // Can't mark while preparing.
    sessionClick("session_item_Milk")
    rule.onNodeWithText("Tap \"Go shopping\" to start marking items").assertIsDisplayed()
    waitTag("state_Milk_NOT_PICKED")

    tag("go_shopping").performClick()
    rule.waitUntil(5000) { rule.onAllNodesWithText("Shopping").fetchSemanticsNodes().isNotEmpty() }
    waitTag("stopwatch")
    sessionClick("session_item_Milk")
    waitTag("state_Milk_PICKED")
    sessionClick("notfound_Bread")
    waitTag("state_Bread_NOT_FOUND")
    tag("progress_text").assertTextContains("1 of 5 picked · 1 not found")

    // Search + type filter.
    tag("session_search").performTextInput("toma")
    waitGone("session_item_Milk")
    tag("session_item_Tomatoes").assertIsDisplayed()
    tag("session_search").performTextClearance()
    waitTag("session_item_Milk")
    tag("filter_dairy").performClick()
    waitGone("session_item_Bread")
    tag("session_item_Milk").assertIsDisplayed()
    tag("filter_dairy").performClick()
    waitTag("session_item_Bread")

    // Hide picked items.
    tag("toggle_hide_picked").performClick()
    waitGone("session_item_Milk")
    waitTag("show_hidden")
    tag("show_hidden").performClick()
    waitTag("session_item_Milk")

    // Finish with price -> history.
    tag("finish_shopping").performClick()
    tag("price_field").performTextInput("87.50")
    tag("confirm_finish").performClick()
    waitTag("total_spent")
    tag("total_spent").assertTextContains("87.50")
    tag("history_price").assertTextContains("87.50")
    waitTag("history_duration")
    val list = runBlocking { c.repo.observeLists().first().single() }
    assertEquals(null, list.activeSessionId)
  }

  @Test fun storesOrderTheSessionAndSharingWorks() {
    val c = InMemoryContainer(auth = InMemoryAuth(alice))
    val listId = runBlocking {
      val id = c.repo.createList("Party", "🎉")
      c.repo.addItem(id, GroceryItem(name = "Milk", category = Category.DAIRY))
      c.repo.addItem(id, GroceryItem(name = "Chips", category = Category.SNACKS))
      id
    }
    launch(c)

    // Create a store where snacks come first.
    tag("tab_stores").performClick()
    tag("new_store_fab").performClick()
    tag("store_name_field").performTextInput("Corner shop")
    repeat(8) { tag("up_snacks").performClick() } // snacks: index 8 -> 0
    tag("save_store").performClick()
    waitTag("store_Corner shop")
    val store = runBlocking { c.repo.observeStores().first().single() }
    assertEquals("snacks", store.categoryOrder.first())
    tag("store_stats_Corner shop").assertTextContains("No trips here yet")
    // Back from the Stores tab returns to the Lists tab.
    rule.activityRule.scenario.onActivity { it.onBackPressedDispatcher.onBackPressed() }

    // Share the list with Bob.
    waitTag("list_card_Party")
    tag("list_card_Party").performClick()
    waitTag("share_button")
    tag("share_button").performClick()
    tag("share_email").performTextInput("bob@example.com")
    tag("share_add").performClick()
    waitTag("member_bob@example.com")
    tag("share_done").performClick()
    val bobRepo = InMemoryShoppingRepository(c.backend, InMemoryAuth(bob))
    assertEquals(listOf("Party"), runBlocking { bobRepo.observeLists().first().map { it.name } })

    // Start a session at the store: snacks listed before dairy.
    tag("start_shopping").performClick()
    tag("store_option_Corner shop").performClick()
    tag("confirm_start_session").performClick()
    waitTag("session_store_name")
    tag("session_store_name").assertTextContains("Corner shop")
    val chipsTop = tag("session_item_Chips").fetchSemanticsNode().boundsInRoot.top
    val milkTop = tag("session_item_Milk").fetchSemanticsNode().boundsInRoot.top
    assertTrue("snacks before dairy", chipsTop < milkTop)

    // Bob marks an item from his phone: Alice's screen updates live.
    tag("go_shopping").performClick()
    val sessionId = runBlocking { c.repo.observeList(listId).first()!!.activeSessionId!! }
    val chipsId = runBlocking { itemsOf(c).first { it.name == "Chips" }.id }
    rule.waitUntil(5000) { runBlocking { bobRepo.observeSession(listId, sessionId).first()?.state?.name == "SHOPPING" } }
    runBlocking { bobRepo.setItemState(listId, sessionId, chipsId, ItemState.PICKED) }
    waitTag("state_Chips_PICKED")

    // Bob cancels the trip: Alice's session screen closes.
    runBlocking { bobRepo.cancelSession(listId, sessionId) }
    waitTag("share_button")
  }

  @Test fun settingsThemeAndHidePicked() {
    val c = InMemoryContainer(auth = InMemoryAuth(alice))
    launch(c)
    tag("settings_button").performClick()
    tag("theme_DARK").performClick()
    rule.waitUntil(3000) { runBlocking { c.settings.settings.first().theme == ThemeMode.DARK } }
    tag("theme_LIGHT").performClick()
    rule.waitUntil(3000) { runBlocking { c.settings.settings.first().theme == ThemeMode.LIGHT } }
    tag("hide_picked_checkbox").performClick()
    rule.waitUntil(3000) { runBlocking { c.settings.settings.first().hidePickedItems } }
    tag("hide_picked_checkbox").assertIsOn()
    tag("stopwatch_checkbox").assertIsOn()
    tag("stopwatch_checkbox").performClick()
    rule.waitUntil(3000) { runBlocking { !c.settings.settings.first().showStopwatch } }
    tag("stopwatch_checkbox").assertIsOff()
    tag("account_email").assertTextContains("alice@example.com")
    tag("sign_out").performClick()
    waitTag("google_sign_in")
  }

  @Test fun swipeTogglesNoNeedAndDeleteLivesInTheEditor() {
    val c = InMemoryContainer(auth = InMemoryAuth(alice))
    runBlocking {
      val id = c.repo.createList("Swipe", "🧹")
      c.repo.addItem(id, GroceryItem(name = "Milk", category = Category.DAIRY))
    }
    launch(c)
    tag("list_card_Swipe").performClick()
    waitTag("item_Milk")
    val milk = rule.onNodeWithTag("item_Milk")
    fun noNeed() = runBlocking { itemsOf(c) }.single().noNeed

    // A quick, short flick to the left bounces back.
    milk.performTouchInput { swipeLeft(startX = right - 10f, endX = right - 10f - width * 0.25f, durationMillis = 60) }
    rule.waitForIdle()
    assertFalse(noNeed())
    // Left-to-right does nothing on a needed item.
    milk.performTouchInput { swipeRight(startX = left + 10f, endX = right - 10f, durationMillis = 300) }
    rule.waitForIdle()
    assertFalse(noNeed())

    // A full right-to-left swipe marks it "no need"; it stays on the list.
    milk.performTouchInput { swipeLeft(startX = right - 10f, endX = left + 10f, durationMillis = 400) }
    rule.waitUntil(5000) { noNeed() }
    tag("item_Milk").assertIsDisplayed()
    // Right-to-left again does nothing; left-to-right makes it needed again.
    milk.performTouchInput { swipeLeft(startX = right - 10f, endX = left + 10f, durationMillis = 400) }
    rule.waitForIdle()
    assertTrue(noNeed())
    milk.performTouchInput { swipeRight(startX = left + 10f, endX = right - 10f, durationMillis = 400) }
    rule.waitUntil(5000) { !noNeed() }

    // Deleting is done from the item's editor, with Undo.
    milk.performClick()
    waitTag("delete_item")
    tag("delete_item").performClick()
    waitGone("item_Milk")
    rule.onNodeWithText("Undo").performClick()
    waitTag("item_Milk")
  }

  @Test fun emptyListOffersPopularItemsAndDeleteList() {
    val c = InMemoryContainer(auth = InMemoryAuth(alice))
    runBlocking { c.repo.createList("Fresh", "🥦") }
    launch(c)
    tag("list_card_Fresh").performClick()
    waitTag("suggestion_Milk")
    tag("suggestion_Milk").performClick()
    waitTag("item_Milk")
    rule.onAllNodesWithTag("suggestion_Milk", useUnmergedTree = true).assertCountEquals(0)

    // Duplicate opens the copy, with the same items.
    tag("list_menu").performClick()
    tag("menu_duplicate").performClick()
    rule.waitUntil(5_000) {
      rule.onAllNodesWithText("Fresh (copy)", useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty()
    }
    waitTag("item_Milk")

    // Deleting the copy returns home, where the original remains; then delete it too.
    tag("list_menu").performClick()
    tag("delete_list").performClick()
    tag("confirm_delete").performClick()
    waitTag("list_card_Fresh")
    tag("list_card_Fresh").performClick()
    waitTag("item_Milk")
    tag("list_menu").performClick()
    tag("delete_list").performClick()
    tag("confirm_delete").performClick()
    waitTag("create_first_list")
  }

  @Test fun tripsStoresPaymentsAndAnalysisAcrossLists() {
    val c = InMemoryContainer(auth = InMemoryAuth(alice))
    val ids = runBlocking {
      val home = c.repo.createList("Home", "🏠")
      val party = c.repo.createList("Party", "🎉")
      val storeId = c.repo.saveStore(Store(name = "Corner shop"))
      val corner = c.repo.observeStores().first().single { it.id == storeId }
      listOf(
        finishTrip(c, home, corner, 100.0),
        finishTrip(c, home, null, 50.5),
        finishTrip(c, party, corner, 25.0),
        finishTrip(c, party, null, null), // no price: a trip, but not a payment
      )
    }
    launch(c)
    waitTag("list_card_Home")

    // Trips: every finished trip of every list, filterable by list.
    tag("tab_trips").performClick()
    waitTag("trips_count")
    tag("trips_count").assertTextContains("4 trips")
    tag("trips_filter_Party").performClick()
    rule.waitUntil(5000) { runCatching { tag("trips_count").assertTextContains("2 trips") }.isSuccess }
    waitGone("history_${ids[0]}")
    tag("trips_filter_all").performClick()
    waitTag("history_${ids[0]}")

    // Stores: trips and spending per store.
    tag("tab_stores").performClick()
    waitTag("store_stats_Corner shop")
    tag("store_stats_Corner shop").assertTextContains("2 trips", substring = true)
    tag("store_stats_Corner shop").assertTextContains("125.00", substring = true)

    // Spending > Payments: grouped by month, unpriced trips left out.
    tag("tab_spending").performClick()
    waitTag("payments_all_time")
    tag("payments_all_time").assertTextContains("175.50")
    tag("payments_this_month").assertTextContains("175.50")
    rule.onAllNodesWithTag("month_total_2023-11", useUnmergedTree = true).assertCountEquals(1)
    tag("month_total_2023-11").assertTextContains("175.50")
    tag("payment_${ids[2]}").assertTextContains("25.00")
    assertTrue(rule.onAllNodesWithTag("payment_${ids[3]}", useUnmergedTree = true).fetchSemanticsNodes().isEmpty())

    // Spending > Analysis: totals, monthly chart and breakdowns.
    tag("spending_analysis").performClick()
    waitTag("analysis_total")
    tag("analysis_total").assertTextContains("175.50")
    tag("analysis_trips").assertTextContains("3")
    tag("analysis_avg").assertTextContains("58.50")
    tag("analysis").performScrollToNode(hasTestTag("chart_monthly"))
    tag("bar_2023-11").assertIsDisplayed()
    rule.onNodeWithTag("bar_detail").assertTextContains("175.50", substring = true)
    rule.onNodeWithTag("bar_detail").assertTextContains("3 trips", substring = true)
    tag("analysis").performScrollToNode(hasTestTag("share_store_Corner shop"))
    rule.onNodeWithTag("share_store_Corner shop").assertTextContains("125.00", substring = true)
    rule.onNodeWithTag("share_store_Corner shop").assertTextContains("71%", substring = true)
    tag("analysis").performScrollToNode(hasTestTag("share_list_${runBlocking { listIdOf(c, "Home") }}"))
    tag("analysis").performScrollToNode(hasTestTag("period_MONTHS_3"))
    tag("period_MONTHS_3").performClick()
    tag("analysis").performScrollToNode(hasTestTag("analysis_total"))
    tag("analysis_total").assertTextContains("175.50")

    // Back returns to the Lists tab.
    rule.activityRule.scenario.onActivity { it.onBackPressedDispatcher.onBackPressed() }
    waitTag("list_card_Home")
  }

  private suspend fun finishTrip(c: InMemoryContainer, listId: String, store: Store?, price: Double?): String {
    val s = c.repo.startSession(listId, store)
    c.repo.setSessionState(listId, s, SessionState.SHOPPING)
    c.repo.finishSession(listId, s, price, 0, 0, 0, emptyList())
    return s
  }

  private suspend fun listIdOf(c: InMemoryContainer, name: String) = c.repo.observeLists().first().single { it.name == name }.id

  private suspend fun itemsOf(c: InMemoryContainer): List<GroceryItem> {
    val list = c.repo.observeLists().first().first()
    return c.repo.observeItems(list.id).first()
  }
}
