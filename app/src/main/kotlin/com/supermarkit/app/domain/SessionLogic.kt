package com.supermarkit.app.domain

import com.supermarkit.app.model.Category
import com.supermarkit.app.model.GroceryItem
import com.supermarkit.app.model.ItemState
import com.supermarkit.app.model.SessionState
import com.supermarkit.app.model.ShoppingSession
import java.util.Locale

data class CategoryGroup(val category: Category, val items: List<GroceryItem>)

data class Progress(val total: Int, val picked: Int, val notFound: Int) {
  val remaining: Int get() = total - picked - notFound
  val fraction: Float get() = if (total == 0) 0f else (picked + notFound).toFloat() / total
}

/** Stopwatch fields of a session: running since [startedAt] (null = stopped) plus [elapsedMs] banked. */
data class Stopwatch(val startedAt: Long?, val elapsedMs: Long)

object SessionLogic {

  /** Total time spent in the shopping state, including the stretch running now. */
  fun shoppingElapsedMs(s: ShoppingSession, now: Long): Long =
    s.shoppingElapsedMs + (s.shoppingStartedAt?.let { (now - it).coerceAtLeast(0L) } ?: 0L)

  /** The stopwatch runs only while shopping: it starts on entering SHOPPING and banks the time on leaving it. */
  fun stopwatchAfter(s: ShoppingSession, newState: SessionState, now: Long): Stopwatch = when {
    newState == SessionState.SHOPPING ->
      if (s.shoppingStartedAt != null) Stopwatch(s.shoppingStartedAt, s.shoppingElapsedMs) else Stopwatch(now, s.shoppingElapsedMs)
    else -> Stopwatch(null, shoppingElapsedMs(s, now))
  }

  /** 5:07, 12:00, 1:02:03. */
  fun formatStopwatch(ms: Long): String {
    val total = (ms.coerceAtLeast(0L) / 1000)
    val h = total / 3600
    val m = (total % 3600) / 60
    val sec = total % 60
    return if (h > 0) String.format(Locale.ROOT, "%d:%02d:%02d", h, m, sec) else String.format(Locale.ROOT, "%d:%02d", m, sec)
  }

  /** Groups items by type, with types ordered by the store's aisle order (unknown types last). */
  fun groupByStoreOrder(items: List<GroceryItem>, order: List<String>): List<CategoryGroup> {
    val rank = order.withIndex().associate { it.value to it.index }
    return items.groupBy { it.category }
      .entries
      .sortedWith(compareBy({ rank[it.key.key] ?: (order.size + it.key.ordinal) }, { it.key.ordinal }))
      .map { (cat, list) -> CategoryGroup(cat, list.sortedBy { it.name.lowercase(Locale.ROOT) }) }
  }

  /** Default grouping for the list editor (natural type order). */
  fun groupForEditing(items: List<GroceryItem>): List<CategoryGroup> =
    groupByStoreOrder(items, Category.defaultOrder)

  fun filter(
    items: List<GroceryItem>,
    query: String,
    categories: Set<Category>,
    states: Map<String, ItemState> = emptyMap(),
    hidePicked: Boolean = false,
  ): List<GroceryItem> {
    val q = Catalog.normalize(query)
    return items.filter { item ->
      (q.isEmpty() || Catalog.normalize(item.name).contains(q)) &&
        (categories.isEmpty() || item.category in categories) &&
        (!hidePicked || (states[item.id] ?: ItemState.NOT_PICKED) != ItemState.PICKED)
    }
  }

  fun progress(items: List<GroceryItem>, states: Map<String, ItemState>): Progress {
    var picked = 0
    var notFound = 0
    items.forEach {
      when (states[it.id]) {
        ItemState.PICKED -> picked++
        ItemState.NOT_FOUND -> notFound++
        else -> {}
      }
    }
    return Progress(items.size, picked, notFound)
  }

  /** Tapping an item: not picked -> picked -> not picked. A "didn't find" item becomes picked. */
  fun onTap(current: ItemState): ItemState = when (current) {
    ItemState.NOT_PICKED -> ItemState.PICKED
    ItemState.PICKED -> ItemState.NOT_PICKED
    ItemState.NOT_FOUND -> ItemState.PICKED
  }

  fun onToggleNotFound(current: ItemState): ItemState =
    if (current == ItemState.NOT_FOUND) ItemState.NOT_PICKED else ItemState.NOT_FOUND

  fun canTransition(from: SessionState, to: SessionState): Boolean = when (from) {
    SessionState.PREPARE -> to == SessionState.SHOPPING
    SessionState.SHOPPING -> to == SessionState.FINISHED || to == SessionState.PREPARE
    SessionState.FINISHED -> false
  }

  /** Items can only be marked while actually shopping. */
  fun canMarkItems(state: SessionState) = state == SessionState.SHOPPING
}

fun formatQuantity(q: Double): String =
  if (q % 1.0 == 0.0) q.toLong().toString() else String.format(Locale.US, "%.2f", q).trimEnd('0').trimEnd('.')

/** Step used by the +/- buttons for a unit. */
fun stepFor(unit: com.supermarkit.app.model.QtyUnit): Double = when (unit) {
  com.supermarkit.app.model.QtyUnit.KG, com.supermarkit.app.model.QtyUnit.L -> 0.5
  com.supermarkit.app.model.QtyUnit.G, com.supermarkit.app.model.QtyUnit.ML -> 100.0
  else -> 1.0
}
