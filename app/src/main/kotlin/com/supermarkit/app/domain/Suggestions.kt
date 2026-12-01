package com.supermarkit.app.domain

import com.supermarkit.app.model.Category
import com.supermarkit.app.model.FrequentItem
import com.supermarkit.app.model.GroceryItem
import com.supermarkit.app.model.QtyUnit

data class Suggestion(
  val name: String,
  val category: Category,
  val unit: QtyUnit = QtyUnit.UNIT,
  val picture: String? = null,
  val fromHistory: Boolean = false,
  val inList: Boolean = false,
)

object Suggestions {
  private fun hasHebrew(s: String) = s.any { it in '֐'..'׿' }

  /** Suggestions for the quick-add bar. [input] may contain an amount ("2 mi" -> suggests Milk). */
  fun forInput(
    input: String,
    frequent: List<FrequentItem>,
    items: List<GroceryItem>,
    hebrewUi: Boolean,
    limit: Int = 8,
  ): List<Suggestion> {
    val inList = items.map { Catalog.normalize(it.name) }.toSet()
    val lastSegment = QuickAddParser.split(input).lastOrNull().orEmpty()
    val query = if (lastSegment.isBlank()) "" else Catalog.normalize(QuickAddParser.parseOne(lastSegment).name)

    if (query.isEmpty()) {
      // Nothing typed: offer the user's usual items (or popular ones) not yet in the list.
      val usual = frequent.filter { Catalog.normalize(it.name) !in inList }
        .map { Suggestion(it.name, it.category, it.unit, it.picture, fromHistory = true) }
      if (usual.isNotEmpty()) return usual.take(limit)
      return Catalog.popular
        .filter { Catalog.normalize(it.en) !in inList && Catalog.normalize(it.he) !in inList }
        .map { Suggestion(it.nameFor(hebrewUi), it.category, it.unit) }
        .take(limit)
    }

    val hebrew = hasHebrew(query) || (hebrewUi && !query.any { it in 'a'..'z' })
    val seen = mutableSetOf<String>()
    val out = mutableListOf<Suggestion>()

    frequent
      .filter { Catalog.normalize(it.name).let { n -> n.startsWith(query) || n.split(' ').any { w -> w.startsWith(query) } } }
      .sortedWith(compareBy({ !Catalog.normalize(it.name).startsWith(query) }, { -it.count }))
      .forEach { f ->
        val n = Catalog.normalize(f.name)
        if (seen.add(n)) {
          Catalog.find(f.name)?.let { seen += Catalog.normalize(it.en); seen += Catalog.normalize(it.he) }
          out += Suggestion(f.name, f.category, f.unit, f.picture, fromHistory = true, inList = n in inList)
        }
      }

    Catalog.search(query, limit * 2).forEach { e ->
      val en = Catalog.normalize(e.en)
      val he = Catalog.normalize(e.he)
      if (en in seen || he in seen) return@forEach
      seen += en; seen += he
      val name = e.nameFor(hebrew)
      out += Suggestion(name, e.category, e.unit, inList = en in inList || he in inList)
    }
    return out.take(limit)
  }
}

object ItemResolver {
  /** Builds a full item from what the user typed, filling in type/unit/picture from history and the catalog. */
  fun resolve(entry: ParsedEntry, frequent: List<FrequentItem>, template: Suggestion? = null): GroceryItem {
    val name = template?.name ?: entry.name
    val key = Catalog.normalize(name)
    val freq = frequent.firstOrNull { Catalog.normalize(it.name) == key }
    val cat = Catalog.find(name)
    val category = template?.category ?: freq?.category ?: cat?.category ?: CategoryGuesser.guess(name)
    val unit = entry.unit
      ?: if (entry.quantity != null) QtyUnit.UNIT else (template?.unit ?: freq?.unit ?: cat?.unit ?: QtyUnit.UNIT)
    val quantity = entry.quantity ?: defaultQuantity(unit)
    return GroceryItem(
      name = name,
      category = category,
      quantity = quantity,
      unit = unit,
      picture = template?.picture ?: freq?.picture,
    )
  }

  fun defaultQuantity(unit: QtyUnit) = when (unit) {
    QtyUnit.G, QtyUnit.ML -> 500.0
    else -> 1.0
  }

  /** Adding something already on the list bumps its amount instead of creating a duplicate. */
  fun findDuplicate(items: List<GroceryItem>, name: String): GroceryItem? {
    val n = Catalog.normalize(name)
    return items.firstOrNull { Catalog.normalize(it.name) == n }
  }

  fun merge(existing: GroceryItem, added: GroceryItem): GroceryItem =
    // Adding an item that was marked "no need" makes it needed again, with the new amount.
    if (existing.noNeed) existing.copy(noNeed = false, quantity = added.quantity, unit = added.unit)
    else if (existing.unit == added.unit) existing.copy(quantity = existing.quantity + added.quantity)
    else existing.copy(quantity = added.quantity, unit = added.unit)
}
