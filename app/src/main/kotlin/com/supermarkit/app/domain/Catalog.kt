package com.supermarkit.app.domain

import com.supermarkit.app.model.Category
import com.supermarkit.app.model.QtyUnit

/** A well-known grocery product, bilingual, with a pre-assigned type. */
data class CatalogEntry(
  val en: String,
  val he: String,
  val category: Category,
  val unit: QtyUnit = QtyUnit.UNIT,
) {
  fun nameFor(hebrew: Boolean) = if (hebrew) he else en
}

/** Built-in bilingual catalog used for instant suggestions and automatic type detection. */
object Catalog {
  private val raw = """
    Tomatoes|עגבניות|produce|kg
    Cucumbers|מלפפונים|produce|kg
    Onions|בצל|produce|kg
    Garlic|שום|produce
    Potatoes|תפוחי אדמה|produce|kg
    Sweet potatoes|בטטה|produce|kg
    Carrots|גזר|produce|kg
    Lettuce|חסה|produce
    Cabbage|כרוב|produce
    Peppers|פלפלים|produce|kg
    Zucchini|קישואים|produce|kg
    Eggplant|חציל|produce
    Avocado|אבוקדו|produce
    Lemons|לימונים|produce|kg
    Apples|תפוחים|produce|kg
    Bananas|בננות|produce|kg
    Oranges|תפוזים|produce|kg
    Grapes|ענבים|produce|kg
    Strawberries|תותים|produce|pack
    Watermelon|אבטיח|produce
    Melon|מלון|produce
    Mushrooms|פטריות|produce|pack
    Parsley|פטרוזיליה|produce
    Cilantro|כוסברה|produce
    Dill|שמיר|produce
    Mint|נענע|produce
    Spinach|תרד|produce|pack
    Broccoli|ברוקולי|produce
    Cauliflower|כרובית|produce
    Corn|תירס|produce
    Milk|חלב|dairy|l
    Eggs|ביצים|dairy|pack
    Butter|חמאה|dairy
    Cheese|גבינה|dairy
    Yellow cheese|גבינה צהובה|dairy|g
    Cottage cheese|קוטג׳|dairy
    Cream cheese|גבינת שמנת|dairy
    White cheese|גבינה לבנה|dairy
    Yogurt|יוגורט|dairy
    Sour cream|שמנת חמוצה|dairy
    Cream|שמנת מתוקה|dairy
    Labneh|לבנה|dairy
    Mozzarella|מוצרלה|dairy
    Feta|פטה|dairy
    Chicken breast|חזה עוף|meat|kg
    Chicken thighs|פרגיות|meat|kg
    Whole chicken|עוף שלם|meat
    Ground beef|בשר טחון|meat|kg
    Steak|סטייק|meat
    Turkey|הודו|meat|kg
    Sausages|נקניקיות|meat|pack
    Salami|סלמי|meat
    Salmon|סלמון|meat|kg
    Tuna steak|טונה טרייה|meat
    Fish fillet|פילה דג|meat|kg
    Bread|לחם|bakery
    Pita|פיתות|bakery|pack
    Challah|חלה|bakery
    Baguette|באגט|bakery
    Rolls|לחמניות|bakery|pack
    Tortillas|טורטיות|bakery|pack
    Croissants|קרואסונים|bakery
    Cake|עוגה|bakery
    Rice|אורז|pantry|kg
    Pasta|פסטה|pantry|pack
    Spaghetti|ספגטי|pantry|pack
    Couscous|קוסקוס|pantry|pack
    Flour|קמח|pantry|kg
    Sugar|סוכר|pantry|kg
    Lentils|עדשים|pantry|pack
    Chickpeas|חומוס גרגירים|pantry|pack
    Canned tuna|טונה בקופסה|pantry
    Canned corn|תירס בקופסה|pantry
    Tomato paste|רסק עגבניות|pantry
    Olive oil|שמן זית|pantry|l
    Oil|שמן|pantry|l
    Hummus|חומוס|pantry
    Tahini|טחינה|pantry
    Peanut butter|חמאת בוטנים|pantry
    Honey|דבש|pantry
    Jam|ריבה|pantry
    Breadcrumbs|פירורי לחם|pantry|pack
    Salt|מלח|spices
    Black pepper|פלפל שחור|spices
    Paprika|פפריקה|spices
    Cumin|כמון|spices
    Turmeric|כורכום|spices
    Ketchup|קטשופ|spices
    Mayonnaise|מיונז|spices
    Mustard|חרדל|spices
    Soy sauce|רוטב סויה|spices
    Vinegar|חומץ|spices
    Frozen vegetables|ירקות קפואים|frozen|pack
    Frozen peas|אפונה קפואה|frozen|pack
    Ice cream|גלידה|frozen
    Frozen pizza|פיצה קפואה|frozen
    Schnitzel|שניצל|frozen|pack
    Water|מים|drinks|pack
    Sparkling water|סודה|drinks|pack
    Orange juice|מיץ תפוזים|drinks|l
    Cola|קולה|drinks|l
    Beer|בירה|drinks|pack
    Wine|יין|drinks
    Chocolate|שוקולד|snacks
    Chips|צ׳יפס|snacks|pack
    Bamba|במבה|snacks|pack
    Cookies|עוגיות|snacks|pack
    Crackers|קרקרים|snacks|pack
    Nuts|אגוזים|snacks|g
    Popcorn|פופקורן|snacks
    Coffee|קפה|breakfast
    Tea|תה|breakfast|pack
    Cereal|דגני בוקר|breakfast
    Oats|שיבולת שועל|breakfast|pack
    Granola|גרנולה|breakfast
    Toilet paper|נייר טואלט|household|pack
    Paper towels|מגבות נייר|household|pack
    Dish soap|סבון כלים|household
    Laundry detergent|אבקת כביסה|household
    Trash bags|שקיות אשפה|household|pack
    Aluminum foil|נייר אלומיניום|household
    Sponges|ספוגים|household|pack
    Napkins|מפיות|household|pack
    Batteries|סוללות|household|pack
    Shampoo|שמפו|personal
    Conditioner|מרכך|personal
    Soap|סבון|personal
    Toothpaste|משחת שיניים|personal
    Toothbrush|מברשת שיניים|personal
    Deodorant|דאודורנט|personal
    Diapers|חיתולים|baby|pack
    Baby wipes|מגבונים|baby|pack
    Baby formula|תמ״ל|baby
    Dog food|אוכל לכלבים|pets|kg
    Cat food|אוכל לחתולים|pets|kg
    Cat litter|חול לחתולים|pets
  """.trimIndent()

  val entries: List<CatalogEntry> = raw.lines().filter { it.isNotBlank() }.map { line ->
    val p = line.trim().split('|')
    CatalogEntry(
      en = p[0],
      he = p[1],
      category = Category.fromKey(p[2]),
      unit = if (p.size > 3) QtyUnit.fromKey(p[3]) else QtyUnit.UNIT,
    )
  }

  /** Popular picks offered on an empty list (one tap to add). */
  val popular: List<CatalogEntry> by lazy {
    listOf("Milk", "Eggs", "Bread", "Tomatoes", "Cucumbers", "Bananas", "Cheese", "Coffee", "Toilet paper", "Water")
      .mapNotNull { n -> entries.firstOrNull { it.en == n } }
  }

  fun normalize(s: String): String =
    s.trim().lowercase()
      .replace('׳', '\'').replace('״', '"')
      .replace(Regex("[\"'`]"), "")
      .replace(Regex("\\s+"), " ")

  /** Exact (normalized) match in either language. */
  fun find(name: String): CatalogEntry? {
    val n = normalize(name)
    if (n.isEmpty()) return null
    return entries.firstOrNull { normalize(it.en) == n || normalize(it.he) == n }
      ?: entries.firstOrNull { singular(normalize(it.en)) == singular(n) }
  }

  /** Ranked prefix/substring search across both languages. */
  fun search(query: String, limit: Int = 8): List<CatalogEntry> {
    val q = normalize(query)
    if (q.isEmpty()) return emptyList()
    return entries.mapNotNull { e ->
      val en = normalize(e.en)
      val he = normalize(e.he)
      val score = when {
        en == q || he == q -> 0
        en.startsWith(q) || he.startsWith(q) -> 1
        en.split(' ').any { it.startsWith(q) } || he.split(' ').any { it.startsWith(q) } -> 2
        en.contains(q) || he.contains(q) -> 3
        else -> null
      }
      score?.let { it to e }
    }.sortedWith(compareBy({ it.first }, { it.second.en.length })).take(limit).map { it.second }
  }

  /** Longest catalog name that appears in [normalized] as whole word(s), allowing simple plurals. */
  fun containedEntry(normalized: String): CatalogEntry? {
    val words = normalized.split(' ').map { singular(it) }
    fun contains(phrase: String): Boolean {
      val p = phrase.split(' ').map { singular(it) }
      if (p.isEmpty() || p.size > words.size) return false
      return (0..words.size - p.size).any { i -> words.subList(i, i + p.size) == p }
    }
    return entries
      .flatMap { e -> listOf(normalize(e.en) to e, normalize(e.he) to e) }
      .filter { (phrase, _) -> contains(phrase) }
      .maxByOrNull { it.first.length }?.second
  }

  private fun singular(s: String) = if (s.length > 3) s.removeSuffix("es").removeSuffix("s") else s
}
