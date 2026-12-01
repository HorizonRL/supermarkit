import { QuickAdd } from '../domain/quickAdd'
import { resolveItem } from '../domain/suggestions'
import type { FrequentItem, GroceryItem, InboxEntry } from '../model'
import type { ShoppingRepo, Unsubscribe } from './repo'

const RETRY_MS = 5000

/**
 * Turns voice inbox entries (written by the Keep bridge) into list items, using the same parsing as the
 * quick-add bar. Runs while the app is open; each entry is claimed in a transaction, so with several
 * devices open it is still added exactly once.
 */
export function runVoiceInbox(repo: ShoppingRepo): Unsubscribe {
  const perList = new Map<string, Unsubscribe>()
  const items = new Map<string, GroceryItem[]>()
  let frequent: FrequentItem[] = []
  const stopFrequent = repo.watchFrequent(f => { frequent = f })
  const timers = new Set<ReturnType<typeof setTimeout>>()

  const handle = async (listId: string, entries: InboxEntry[]) => {
    for (const e of entries) {
      if (!(await repo.claimInboxEntry(listId, e.id).catch(() => false))) continue
      const parsed = QuickAdd.parseAll(e.text)
      if (!parsed.length) continue
      const current = items.get(listId) ?? []
      await repo.addOrMerge(listId, current, parsed.map(p => resolveItem(p, frequent)))
    }
  }

  const watch = (listId: string) => {
    const stopItems = repo.watchItems(listId, its => items.set(listId, its))
    const stopInbox = repo.watchInbox(
      listId,
      entries => { void handle(listId, entries) },
      () => {
        // A brand-new list may not be on the server yet: retry.
        stopInbox()
        const t = setTimeout(() => { timers.delete(t); if (perList.has(listId)) { perList.get(listId)?.(); perList.set(listId, watch(listId)) } }, RETRY_MS)
        timers.add(t)
      },
    )
    return () => { stopItems(); stopInbox() }
  }

  const stopLists = repo.watchLists(lists => {
    const ids = new Set(lists.map(l => l.id))
    for (const [id, stop] of perList) if (!ids.has(id)) { stop(); perList.delete(id) }
    for (const id of ids) if (!perList.has(id)) perList.set(id, watch(id))
  })

  return () => {
    stopLists(); stopFrequent()
    perList.forEach(s => s()); perList.clear()
    timers.forEach(clearTimeout)
  }
}
