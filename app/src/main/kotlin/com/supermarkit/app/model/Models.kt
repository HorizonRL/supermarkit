package com.supermarkit.app.model

/** Grocery types. The [key] is what's persisted; labels are localized in the UI layer. */
enum class Category(val key: String, val emoji: String) {
  PRODUCE("produce", "🥦"),
  DAIRY("dairy", "🥛"),
  MEAT("meat", "🥩"),
  BAKERY("bakery", "🍞"),
  PANTRY("pantry", "🥫"),
  SPICES("spices", "🧂"),
  FROZEN("frozen", "🧊"),
  DRINKS("drinks", "🥤"),
  SNACKS("snacks", "🍫"),
  BREAKFAST("breakfast", "🥣"),
  HOUSEHOLD("household", "🧽"),
  PERSONAL("personal", "🧴"),
  BABY("baby", "🍼"),
  PETS("pets", "🐾"),
  OTHER("other", "🛒");

  companion object {
    fun fromKey(key: String?): Category = entries.firstOrNull { it.key == key } ?: OTHER
    val defaultOrder: List<String> = entries.map { it.key }
  }
}

enum class QtyUnit(val key: String) {
  UNIT("unit"), KG("kg"), G("g"), L("l"), ML("ml"), PACK("pack");

  companion object {
    fun fromKey(key: String?): QtyUnit = entries.firstOrNull { it.key == key } ?: UNIT
  }
}

/** One entry in a list: the "key/value dict" of type, name, amount and picture. */
data class GroceryItem(
  val id: String = "",
  val name: String = "",
  val category: Category = Category.OTHER,
  val quantity: Double = 1.0,
  val unit: QtyUnit = QtyUnit.UNIT,
  /** http(s) URL or a `data:image/jpeg;base64,...` URI for uploaded photos. */
  val picture: String? = null,
  val addedBy: String = "",
  val createdAt: Long = 0L,
  /** Kept on the list but not needed this time: hidden while shopping, grayed out in the editor. */
  val noNeed: Boolean = false,
)

data class ShoppingList(
  val id: String = "",
  val name: String = "",
  val emoji: String = "🛒",
  val ownerId: String = "",
  val ownerEmail: String = "",
  val memberEmails: List<String> = emptyList(),
  val memberNames: Map<String, String> = emptyMap(),
  val itemCount: Int = 0,
  val activeSessionId: String? = null,
  val createdAt: Long = 0L,
  val updatedAt: Long = 0L,
)

enum class SessionState { PREPARE, SHOPPING, FINISHED }

enum class ItemState { NOT_PICKED, PICKED, NOT_FOUND }

data class ShoppingSession(
  val id: String = "",
  val listId: String = "",
  val state: SessionState = SessionState.PREPARE,
  val storeId: String? = null,
  val storeName: String? = null,
  val categoryOrder: List<String> = Category.defaultOrder,
  val itemStates: Map<String, ItemState> = emptyMap(),
  val startedBy: String = "",
  val startedByName: String = "",
  val startedAt: Long = 0L,
  val finishedAt: Long? = null,
  val price: Double? = null,
  val pickedCount: Int = 0,
  val notFoundCount: Int = 0,
  val totalCount: Int = 0,
  /** When the current shopping stretch began (client clock); null while not shopping. */
  val shoppingStartedAt: Long? = null,
  /** Shopping time from earlier stretches (e.g. before going back to preparing). */
  val shoppingElapsedMs: Long = 0L,
) {
  fun stateOf(itemId: String): ItemState = itemStates[itemId] ?: ItemState.NOT_PICKED
}

/** A finished trip together with the list it belongs to (for the cross-list Trips and Spending screens). */
data class TripRecord(
  val session: ShoppingSession,
  val listId: String,
  val listName: String,
  val listEmoji: String,
)

/** Raw text waiting to become an item, e.g. something said to a Google Home speaker (written by the Keep bridge). */
data class InboxEntry(
  val id: String = "",
  val text: String = "",
  val source: String = "",
  val createdAt: Long = 0L,
)

/** A store is an ordering of grocery types, matching the aisles of a real shop. */
data class Store(
  val id: String = "",
  val name: String = "",
  val categoryOrder: List<String> = Category.defaultOrder,
)

data class AppUser(
  val uid: String,
  val email: String,
  val displayName: String,
  val photoUrl: String? = null,
)

/** Remembered item the user added before; powers smart suggestions. */
data class FrequentItem(
  val name: String,
  val category: Category,
  val unit: QtyUnit = QtyUnit.UNIT,
  val picture: String? = null,
  val count: Int = 1,
)

enum class ThemeMode { SYSTEM, LIGHT, DARK }

data class AppSettings(
  val theme: ThemeMode = ThemeMode.SYSTEM,
  val hidePickedItems: Boolean = false,
  val showStopwatch: Boolean = true,
)
