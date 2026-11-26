package com.supermarkit.app.domain

import com.supermarkit.app.model.Category
import com.supermarkit.app.model.FrequentItem
import com.supermarkit.app.model.GroceryItem
import com.supermarkit.app.model.ItemState
import com.supermarkit.app.model.QtyUnit
import com.supermarkit.app.model.SessionState
import com.supermarkit.app.model.ShoppingSession
import com.supermarkit.app.ui.session.parsePrice
import com.supermarkit.app.ui.stores.completeOrder
import com.supermarkit.app.ui.stores.moveInOrder
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class QuickAddParserTest {
  @Test fun stopwatchRunsOnlyWhileShopping() {
    var s = ShoppingSession(state = SessionState.PREPARE)
    assertEquals(0L, SessionLogic.shoppingElapsedMs(s, 5_000))
    // Go shopping at t=10s: starts.
    var w = SessionLogic.stopwatchAfter(s, SessionState.SHOPPING, 10_000)
    assertEquals(Stopwatch(10_000, 0), w)
    s = s.copy(state = SessionState.SHOPPING, shoppingStartedAt = w.startedAt, shoppingElapsedMs = w.elapsedMs)
    assertEquals(65_000L, SessionLogic.shoppingElapsedMs(s, 75_000))
    // Re-entering SHOPPING while running keeps the original start.
    assertEquals(w, SessionLogic.stopwatchAfter(s, SessionState.SHOPPING, 20_000))
    // Back to preparing at t=70s: pauses with 60s banked.
    w = SessionLogic.stopwatchAfter(s, SessionState.PREPARE, 70_000)
    assertEquals(Stopwatch(null, 60_000), w)
    s = s.copy(state = SessionState.PREPARE, shoppingStartedAt = null, shoppingElapsedMs = w.elapsedMs)
    assertEquals(60_000L, SessionLogic.shoppingElapsedMs(s, 999_000))
    // Shop again from t=100s, finish at t=130s: 90s total.
    w = SessionLogic.stopwatchAfter(s, SessionState.SHOPPING, 100_000)
    s = s.copy(state = SessionState.SHOPPING, shoppingStartedAt = w.startedAt, shoppingElapsedMs = w.elapsedMs)
    assertEquals(Stopwatch(null, 90_000), SessionLogic.stopwatchAfter(s, SessionState.FINISHED, 130_000))
    // Another device's clock running behind never yields negative time.
    assertEquals(60_000L, SessionLogic.shoppingElapsedMs(s.copy(shoppingElapsedMs = 60_000), 50_000))
  }

  @Test fun stopwatchFormatting() {
    assertEquals("0:00", SessionLogic.formatStopwatch(0))
    assertEquals("0:07", SessionLogic.formatStopwatch(7_900))
    assertEquals("12:05", SessionLogic.formatStopwatch(725_000))
    assertEquals("1:02:03", SessionLogic.formatStopwatch(3_723_000))
    assertEquals("0:00", SessionLogic.formatStopwatch(-5))
  }

  @Test fun plainName() = assertEquals(ParsedEntry("Milk"), QuickAddParser.parseOne("milk"))
  @Test fun leadingQuantity() = assertEquals(ParsedEntry("Milk", 2.0, null), QuickAddParser.parseOne("2 milk"))
  @Test fun leadingQuantityWithX() = assertEquals(ParsedEntry("Eggs", 3.0, null), QuickAddParser.parseOne("3x eggs"))
  @Test fun trailingQuantity() = assertEquals(ParsedEntry("Milk", 3.0, null), QuickAddParser.parseOne("milk x3"))
  @Test fun leadingUnit() = assertEquals(ParsedEntry("Tomatoes", 1.5, QtyUnit.KG), QuickAddParser.parseOne("1.5 kg tomatoes"))
  @Test fun attachedUnit() = assertEquals(ParsedEntry("Cheese", 500.0, QtyUnit.G), QuickAddParser.parseOne("500g cheese"))
  @Test fun trailingUnit() = assertEquals(ParsedEntry("Cola", 1.5, QtyUnit.L), QuickAddParser.parseOne("cola 1.5 l"))
  @Test fun commaDecimal() = assertEquals(ParsedEntry("Apples", 2.5, QtyUnit.KG), QuickAddParser.parseOne("2,5 kg apples"))
  @Test fun hebrewLeading() = assertEquals(ParsedEntry("חלב", 2.0, null), QuickAddParser.parseOne("2 חלב"))
  @Test fun hebrewUnit() = assertEquals(ParsedEntry("עגבניות", 1.0, QtyUnit.KG), QuickAddParser.parseOne("1 קילו עגבניות"))
  @Test fun hebrewTrailing() = assertEquals(ParsedEntry("ביצים", 2.0, QtyUnit.PACK), QuickAddParser.parseOne("ביצים 2 חבילות"))
  @Test fun numberInsideNameIsKept() = assertEquals("7up", QuickAddParser.parseOne("7up").name)
  @Test fun multiLineAndCommas() {
    val all = QuickAddParser.parseAll("milk\n2 bread, eggs;\n\n  ")
    assertEquals(listOf("Milk", "Bread", "Eggs"), all.map { it.name })
    assertEquals(2.0, all[1].quantity)
  }
  @Test fun bulletsStripped() = assertEquals("Milk", QuickAddParser.parseOne("- milk").name)
}

class CatalogAndGuesserTest {
  @Test fun findsBothLanguages() {
    assertEquals(Category.DAIRY, Catalog.find("milk")?.category)
    assertEquals(Category.DAIRY, Catalog.find("חלב")?.category)
    assertEquals("Tomatoes", Catalog.find("tomato")?.en)
  }
  @Test fun searchRanksPrefixFirst() {
    val r = Catalog.search("ch")
    assertTrue(r.first().en.lowercase().startsWith("ch"))
  }
  @Test fun searchHebrew() = assertTrue(Catalog.search("עגב").any { it.en == "Tomatoes" })
  @Test fun guessFromCatalog() = assertEquals(Category.BAKERY, CategoryGuesser.guess("Pita"))
  @Test fun guessFromKeyword() {
    assertEquals(Category.DAIRY, CategoryGuesser.guess("Goat cheese"))
    assertEquals(Category.MEAT, CategoryGuesser.guess("חזה עוף טרי"))
    assertEquals(Category.FROZEN, CategoryGuesser.guess("Frozen berries"))
    assertEquals(Category.DRINKS, CategoryGuesser.guess("Apple juice"))
  }
  @Test fun compoundNamesMatchCatalogWords() {
    assertEquals(Category.PRODUCE, CategoryGuesser.guess("עגבניות שרי"))
    assertEquals(Category.PRODUCE, CategoryGuesser.guess("Cherry tomatoes"))
    assertEquals(Category.HOUSEHOLD, CategoryGuesser.guess("Big trash bags"))
  }
  @Test fun unknownIsOther() = assertEquals(Category.OTHER, CategoryGuesser.guess("Zzyzx"))
  @Test fun everyCatalogEntryHasRealCategory() =
    Catalog.entries.forEach { assertTrue(it.en, it.category != Category.OTHER) }
}

class SuggestionsTest {
  private val items = listOf(GroceryItem(id = "1", name = "Milk", category = Category.DAIRY))

  @Test fun emptyInputOffersPopularNotInList() {
    val s = Suggestions.forInput("", emptyList(), items, hebrewUi = false)
    assertTrue(s.isNotEmpty())
    assertFalse(s.any { it.name == "Milk" })
  }
  @Test fun emptyInputPrefersHistory() {
    val freq = listOf(FrequentItem("Oat milk", Category.DAIRY, count = 5))
    val s = Suggestions.forInput("", freq, items, hebrewUi = false)
    assertEquals(listOf("Oat milk"), s.map { it.name })
    assertTrue(s.first().fromHistory)
  }
  @Test fun typedPrefixMatchesCatalog() {
    val s = Suggestions.forInput("2 ban", emptyList(), emptyList(), hebrewUi = false)
    assertEquals("Bananas", s.first().name)
  }
  @Test fun hebrewQueryGivesHebrewNames() {
    val s = Suggestions.forInput("עגב", emptyList(), emptyList(), hebrewUi = false)
    assertEquals("עגבניות", s.first().name)
  }
  @Test fun marksItemsAlreadyInList() {
    val s = Suggestions.forInput("mil", emptyList(), items, hebrewUi = false)
    assertTrue(s.first { it.name == "Milk" }.inList)
  }
  @Test fun historyBeforeCatalogAndNoDuplicates() {
    val freq = listOf(FrequentItem("Milk", Category.DAIRY, QtyUnit.L, "http://x/milk.jpg", 3))
    val s = Suggestions.forInput("mil", freq, emptyList(), hebrewUi = false)
    assertEquals("Milk", s.first().name)
    assertEquals("http://x/milk.jpg", s.first().picture)
    assertEquals(1, s.count { it.name == "Milk" })
  }
}

class ItemResolverTest {
  @Test fun catalogDefaultsUnit() {
    val i = ItemResolver.resolve(ParsedEntry("Tomatoes"), emptyList())
    assertEquals(Category.PRODUCE, i.category)
    assertEquals(QtyUnit.KG, i.unit)
    assertEquals(1.0, i.quantity, 0.0)
  }
  @Test fun explicitCountMeansUnits() {
    val i = ItemResolver.resolve(ParsedEntry("Milk", 2.0), emptyList())
    assertEquals(QtyUnit.UNIT, i.unit)
    assertEquals(2.0, i.quantity, 0.0)
  }
  @Test fun historyProvidesPictureAndType() {
    val freq = listOf(FrequentItem("Hummus Achla", Category.PANTRY, QtyUnit.UNIT, "data:image/jpeg;base64,AAA", 2))
    val i = ItemResolver.resolve(ParsedEntry("hummus achla"), freq)
    assertEquals(Category.PANTRY, i.category)
    assertEquals("data:image/jpeg;base64,AAA", i.picture)
  }
  @Test fun mergeAddsSameUnit() {
    val a = GroceryItem(id = "1", name = "Milk", quantity = 1.0)
    assertEquals(3.0, ItemResolver.merge(a, a.copy(quantity = 2.0)).quantity, 0.0)
    assertEquals(QtyUnit.L, ItemResolver.merge(a, a.copy(quantity = 2.0, unit = QtyUnit.L)).unit)
  }
  @Test fun duplicateIgnoresCase() =
    assertEquals("1", ItemResolver.findDuplicate(listOf(GroceryItem(id = "1", name = "Milk")), " milk ")?.id)
}

class SessionLogicTest {
  private val items = listOf(
    GroceryItem(id = "a", name = "Milk", category = Category.DAIRY),
    GroceryItem(id = "b", name = "Bread", category = Category.BAKERY),
    GroceryItem(id = "c", name = "Apples", category = Category.PRODUCE),
    GroceryItem(id = "d", name = "Bananas", category = Category.PRODUCE),
    GroceryItem(id = "e", name = "Soap", category = Category.PERSONAL),
  )

  @Test fun groupsFollowStoreOrder() {
    val order = listOf("bakery", "dairy", "produce")
    val g = SessionLogic.groupByStoreOrder(items, order)
    assertEquals(listOf(Category.BAKERY, Category.DAIRY, Category.PRODUCE, Category.PERSONAL), g.map { it.category })
    assertEquals(listOf("Apples", "Bananas"), g[2].items.map { it.name })
  }
  @Test fun defaultOrderUsesEnumOrder() {
    val g = SessionLogic.groupForEditing(items)
    assertEquals(Category.PRODUCE, g.first().category)
  }
  @Test fun filterByNameAndType() {
    assertEquals(listOf("Bananas"), SessionLogic.filter(items, "ban", emptySet()).map { it.name })
    assertEquals(2, SessionLogic.filter(items, "", setOf(Category.PRODUCE)).size)
    assertEquals(listOf("Apples"), SessionLogic.filter(items, "app", setOf(Category.PRODUCE)).map { it.name })
  }
  @Test fun hidePicked() {
    val states = mapOf("a" to ItemState.PICKED, "b" to ItemState.NOT_FOUND)
    val r = SessionLogic.filter(items, "", emptySet(), states, hidePicked = true)
    assertFalse(r.any { it.id == "a" })
    assertTrue(r.any { it.id == "b" })
  }
  @Test fun progressCounts() {
    val p = SessionLogic.progress(items, mapOf("a" to ItemState.PICKED, "b" to ItemState.NOT_FOUND, "c" to ItemState.PICKED))
    assertEquals(Progress(5, 2, 1), p)
    assertEquals(2, p.remaining)
    assertEquals(0.6f, p.fraction, 0.001f)
  }
  @Test fun itemStateCycle() {
    assertEquals(ItemState.PICKED, SessionLogic.onTap(ItemState.NOT_PICKED))
    assertEquals(ItemState.NOT_PICKED, SessionLogic.onTap(ItemState.PICKED))
    assertEquals(ItemState.PICKED, SessionLogic.onTap(ItemState.NOT_FOUND))
    assertEquals(ItemState.NOT_FOUND, SessionLogic.onToggleNotFound(ItemState.PICKED))
    assertEquals(ItemState.NOT_PICKED, SessionLogic.onToggleNotFound(ItemState.NOT_FOUND))
  }
  @Test fun sessionTransitions() {
    assertTrue(SessionLogic.canTransition(SessionState.PREPARE, SessionState.SHOPPING))
    assertFalse(SessionLogic.canTransition(SessionState.PREPARE, SessionState.FINISHED))
    assertTrue(SessionLogic.canTransition(SessionState.SHOPPING, SessionState.FINISHED))
    assertFalse(SessionLogic.canTransition(SessionState.FINISHED, SessionState.SHOPPING))
    assertFalse(SessionLogic.canMarkItems(SessionState.PREPARE))
    assertTrue(SessionLogic.canMarkItems(SessionState.SHOPPING))
  }
  @Test fun quantityFormatting() {
    assertEquals("2", formatQuantity(2.0))
    assertEquals("1.5", formatQuantity(1.5))
    assertEquals("0.25", formatQuantity(0.25))
  }
  @Test fun priceParsing() {
    assertEquals(123.5, parsePrice("123,50")!!, 0.001)
    assertEquals(99.9, parsePrice("₪99.90")!!, 0.001)
    assertNull(parsePrice(""))
  }
  @Test fun storeOrderEditing() {
    assertEquals(listOf("b", "a", "c"), moveInOrder(listOf("a", "b", "c"), 1, -1))
    assertEquals(listOf("a", "b", "c"), moveInOrder(listOf("a", "b", "c"), 0, -1))
    val full = completeOrder(listOf("frozen", "dairy", "bogus"))
    assertEquals(listOf("frozen", "dairy"), full.take(2))
    assertEquals(Category.entries.size, full.size)
  }
}
