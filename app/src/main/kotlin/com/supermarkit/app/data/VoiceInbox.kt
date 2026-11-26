package com.supermarkit.app.data

import com.supermarkit.app.domain.ItemResolver
import com.supermarkit.app.domain.QuickAddParser
import com.supermarkit.app.model.GroceryItem
import com.supermarkit.app.model.InboxEntry
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.retryWhen
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch

data class AddResult(val names: List<String>, val merged: List<String>)

/** Adds items to a list; anything already on it gets its amount bumped instead of a duplicate row. */
suspend fun ShoppingRepository.addOrMerge(listId: String, current: List<GroceryItem>, newItems: List<GroceryItem>): AddResult {
  val names = mutableListOf<String>()
  val merged = mutableListOf<String>()
  val known = current.toMutableList()
  newItems.forEach { item ->
    val dup = ItemResolver.findDuplicate(known, item.name)
    if (dup != null) {
      val updated = ItemResolver.merge(dup, item)
      updateItem(listId, updated)
      known[known.indexOf(dup)] = updated
      merged += dup.name
    } else {
      addItem(listId, item)
      known += item
    }
    names += item.name
  }
  return AddResult(names, merged)
}

/**
 * Turns voice inbox entries into list items, using the same parsing as the quick-add bar
 * ("2 milk", "חלב", "1.5 kg tomatoes"). Runs while the app is open; each entry is claimed
 * in a transaction, so with several devices open it is still added exactly once.
 */
class VoiceInboxProcessor(private val repo: ShoppingRepository) {
  private companion object { const val RETRY_MS = 5_000L }

  suspend fun run() {
    repo.observeLists().map { lists -> lists.map { it.id }.toSet() }.distinctUntilChanged().collectLatest { ids ->
      coroutineScope {
        ids.forEach { listId ->
          launch {
            repo.observeInbox(listId)
              .retryWhen { _, _ -> delay(RETRY_MS); true } // e.g. the list was just created and isn't on the server yet
              .collect { entries -> entries.forEach { process(listId, it) } }
          }
        }
      }
    }
  }

  /** @return the names added, or null if another device got the entry first (or it failed). */
  suspend fun process(listId: String, entry: InboxEntry): List<String>? {
    val claimed = runCatching { repo.claimInboxEntry(listId, entry.id) }.getOrDefault(false)
    if (!claimed) return null
    val parsed = QuickAddParser.parseAll(entry.text)
    if (parsed.isEmpty()) return emptyList()
    val frequent = repo.observeFrequentItems().first()
    val current = repo.observeItems(listId).first()
    return repo.addOrMerge(listId, current, parsed.map { ItemResolver.resolve(it, frequent) }).names
  }
}
