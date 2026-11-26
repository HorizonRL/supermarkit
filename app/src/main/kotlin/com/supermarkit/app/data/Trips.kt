package com.supermarkit.app.data

import com.supermarkit.app.domain.Spending
import com.supermarkit.app.model.TripRecord
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map

/**
 * Finished trips of every list the user is a member of, newest first.
 * Built from the per-list history listeners, so it follows the same security rules.
 * Trips of a list the user left are no longer visible.
 */
@OptIn(ExperimentalCoroutinesApi::class)
fun ShoppingRepository.observeAllTrips(): Flow<List<TripRecord>> =
  observeLists()
    // Item counts change all the time; only re-subscribe when the set of lists (or their labels) changes.
    .map { lists -> lists.map { Triple(it.id, it.name, it.emoji) } }
    .distinctUntilChanged()
    .flatMapLatest { lists ->
      if (lists.isEmpty()) flowOf(emptyList())
      else combine(
        lists.map { (id, name, emoji) -> observeHistory(id).map { h -> h.map { TripRecord(it, id, name, emoji) } } },
      ) { parts -> parts.flatMap { it }.sortedByDescending(Spending::time) }
    }
