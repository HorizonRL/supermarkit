import type { ShoppingList } from '../model'
import { normalize } from './catalog'

/** What to call each list, by id. Lists with the same name get their owner's name, or a number, to tell them apart. */
export function listNames(lists: ShoppingList[], myUid: string): Record<string, string> {
  const out: Record<string, string> = {}
  const seen = new Map<string, number>()
  // Oldest first, so a list keeps its number when another is added.
  for (const l of [...lists].sort((a, b) => a.createdAt - b.createdAt)) {
    const shared = l.ownerId !== myUid && lists.some(o => o !== l && normalize(o.name) === normalize(l.name))
    const name = shared ? `${l.name} (${l.memberNames[l.ownerEmail] ?? l.ownerEmail})` : l.name
    const n = (seen.get(normalize(name)) ?? 0) + 1
    seen.set(normalize(name), n)
    out[l.id] = n > 1 ? `${name} (${n})` : name
  }
  return out
}
