package com.supermarkit.app.domain

import com.supermarkit.app.model.Category
import com.supermarkit.app.model.QtyUnit

data class ParsedEntry(
  val name: String,
  val quantity: Double? = null,
  val unit: QtyUnit? = null,
)

/**
 * Parses free text typed in the quick-add bar, e.g. "2 milk", "milk x3", "1.5 kg tomatoes",
 * "500g cheese", "חלב 2". Several entries can be separated by new lines, commas or semicolons.
 */
object QuickAddParser {
  private val unitWords: List<Pair<String, QtyUnit>> = listOf(
    "kilograms" to QtyUnit.KG, "kilogram" to QtyUnit.KG, "kilo" to QtyUnit.KG, "kgs" to QtyUnit.KG, "kg" to QtyUnit.KG,
    "ק\"ג" to QtyUnit.KG, "ק״ג" to QtyUnit.KG, "קג" to QtyUnit.KG, "קילו" to QtyUnit.KG,
    "grams" to QtyUnit.G, "gram" to QtyUnit.G, "gr" to QtyUnit.G, "g" to QtyUnit.G, "גרם" to QtyUnit.G,
    "milliliters" to QtyUnit.ML, "ml" to QtyUnit.ML, "מ\"ל" to QtyUnit.ML, "מ״ל" to QtyUnit.ML,
    "liters" to QtyUnit.L, "liter" to QtyUnit.L, "litres" to QtyUnit.L, "litre" to QtyUnit.L, "l" to QtyUnit.L,
    "ליטר" to QtyUnit.L, "ליטרים" to QtyUnit.L,
    "packs" to QtyUnit.PACK, "pack" to QtyUnit.PACK, "pkg" to QtyUnit.PACK, "חבילות" to QtyUnit.PACK, "חבילה" to QtyUnit.PACK,
    "pcs" to QtyUnit.UNIT, "pc" to QtyUnit.UNIT, "units" to QtyUnit.UNIT, "unit" to QtyUnit.UNIT, "יחידות" to QtyUnit.UNIT,
    "יח" to QtyUnit.UNIT, "יח'" to QtyUnit.UNIT,
  ).sortedByDescending { it.first.length }

  private val unitAlt = unitWords.joinToString("|") { Regex.escape(it.first) }
  private const val NUM = "(\\d+(?:[.,]\\d+)?)"

  // "2 milk", "2x milk", "1.5 kg tomatoes", "500g cheese"
  private val leading = Regex("^$NUM\\s*(?:[x×*])?\\s*(?:($unitAlt)\\.?)?\\s+(.+)$", RegexOption.IGNORE_CASE)
  // "milk 2", "milk x2", "tomatoes 1.5kg"
  private val trailing = Regex("^(.+?)\\s+(?:[x×*]\\s*)?$NUM\\s*(?:($unitAlt)\\.?)?$", RegexOption.IGNORE_CASE)

  fun split(input: String): List<String> =
    input.split('\n', ',', ';', '،').map { it.trim() }.filter { it.isNotEmpty() }

  fun parseAll(input: String): List<ParsedEntry> = split(input).map { parseOne(it) }.filter { it.name.isNotBlank() }

  fun parseOne(text: String): ParsedEntry {
    val t = text.trim().replace(Regex("\\s+"), " ")
    leading.matchEntire(t)?.let { m ->
      return ParsedEntry(cleanName(m.groupValues[3]), num(m.groupValues[1]), unitOf(m.groupValues[2]))
    }
    trailing.matchEntire(t)?.let { m ->
      return ParsedEntry(cleanName(m.groupValues[1]), num(m.groupValues[2]), unitOf(m.groupValues[3]))
    }
    return ParsedEntry(cleanName(t))
  }

  private fun num(s: String): Double? = s.replace(',', '.').toDoubleOrNull()?.takeIf { it > 0 }

  private fun unitOf(s: String?): QtyUnit? {
    if (s.isNullOrBlank()) return null
    val n = s.lowercase()
    return unitWords.firstOrNull { it.first.lowercase() == n }?.second
  }

  private fun cleanName(s: String): String {
    val n = s.trim().trim('-', '–', '•', '*').trim()
    return n.replaceFirstChar { if (it.isLowerCase()) it.titlecase() else it.toString() }
  }
}

/** Picks a grocery type for a free-text name. */
object CategoryGuesser {
  private val keywords: List<Pair<Category, List<String>>> = listOf(
    Category.FROZEN to listOf("frozen", "קפוא", "ice cream", "גלידה"),
    Category.DAIRY to listOf("milk", "cheese", "yogurt", "yoghurt", "butter", "cream", "חלב", "גבינ", "יוגורט", "חמאה", "שמנת", "מעדן", "קוטג"),
    Category.MEAT to listOf("chicken", "beef", "meat", "steak", "fish", "salmon", "turkey", "lamb", "עוף", "בשר", "סטייק", "דג", "סלמון", "הודו", "כבש", "קבב"),
    Category.BAKERY to listOf("bread", "bun", "bagel", "pita", "cake", "לחם", "פית", "לחמני", "עוג", "בייגל", "מאפה"),
    Category.DRINKS to listOf("juice", "water", "soda", "cola", "beer", "wine", "drink", "מיץ", "מים", "שתיי", "בירה", "יין", "משקה"),
    Category.SNACKS to listOf("chocolate", "chips", "candy", "snack", "cookie", "biscuit", "שוקולד", "חטיף", "ממתק", "עוגי", "ביסקוויט"),
    Category.BREAKFAST to listOf("coffee", "tea", "cereal", "granola", "oat", "קפה", "תה", "דגני", "גרנולה"),
    Category.SPICES to listOf("sauce", "spice", "salt", "pepper", "rotev", "רוטב", "תבלין", "מלח"),
    Category.PANTRY to listOf("rice", "pasta", "noodle", "flour", "sugar", "oil", "can", "beans", "אורז", "פסטה", "קמח", "סוכר", "שמן", "שימור", "אטריות", "שעועית"),
    Category.HOUSEHOLD to listOf("paper", "detergent", "clean", "bags", "foil", "bleach", "נייר", "ניקוי", "אקונומיקה", "שקיות", "כביסה", "מטהר"),
    Category.PERSONAL to listOf("shampoo", "soap", "tooth", "deodorant", "razor", "lotion", "שמפו", "סבון", "שיניים", "דאודורנט", "קרם", "סכין גילוח"),
    Category.BABY to listOf("diaper", "baby", "wipes", "חיתול", "תינוק", "מגבונים", "מטרנה"),
    Category.PETS to listOf("dog", "cat", "pet", "כלב", "חתול"),
    Category.PRODUCE to listOf("fruit", "vegetable", "salad", "apple", "berry", "פרי", "ירק", "סלט", "תפוח"),
  )

  fun guess(name: String): Category {
    Catalog.find(name)?.let { return it.category }
    val n = Catalog.normalize(name)
    if (n.isEmpty()) return Category.OTHER
    keywords.forEach { (cat, words) -> if (words.any { n.contains(it) }) return cat }
    // Compound names containing a known product as whole words: "cherry tomatoes", "עגבניות שרי".
    Catalog.containedEntry(n)?.let { return it.category }
    Catalog.search(n, 1).firstOrNull()?.let { e ->
      val en = Catalog.normalize(e.en)
      val he = Catalog.normalize(e.he)
      if (en.startsWith(n) || he.startsWith(n) || n.startsWith(en) || n.startsWith(he)) return e.category
    }
    return Category.OTHER
  }
}
