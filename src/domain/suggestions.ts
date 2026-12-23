import { type Category, type FrequentItem, type GroceryItem, type QtyUnit, newItem } from '../model'
import { findInCatalog, hasHebrew, nameFor, normalize, POPULAR, searchCatalog } from './catalog'
import { guessCategory, type ParsedEntry, QuickAdd } from './quickAdd'

export interface Suggestion {
  name: string
  category: Category
  unit: QtyUnit
  picture: string | null
  fromHistory: boolean
  inList: boolean
}

const sug = (s: Partial<Suggestion> & Pick<Suggestion, 'name' | 'category'>): Suggestion => ({
  unit: 'unit', picture: null, fromHistory: false, inList: false, ...s,
})

/** Suggestions for the quick-add bar. [input] may contain an amount ("2 mi" -> suggests Milk). */
export function suggestionsFor(
  input: string,
  frequent: FrequentItem[],
  items: GroceryItem[],
  hebrewUi: boolean,
  limit = 8,
): Suggestion[] {
  const inList = new Set(items.map(i => normalize(i.name)))
  const lastSegment = QuickAdd.split(input).at(-1) ?? ''
  const query = lastSegment.trim() ? normalize(QuickAdd.parseOne(lastSegment).name) : ''

  if (!query) {
    // Nothing typed: offer the user's usual items (or popular ones) not yet in the list.
    const usual = frequent
      .filter(f => !inList.has(normalize(f.name)))
      .map(f => sug({ name: f.name, category: f.category, unit: f.unit, picture: f.picture, fromHistory: true }))
    if (usual.length) return usual.slice(0, limit)
    return POPULAR.filter(e => !inList.has(normalize(e.en)) && !inList.has(normalize(e.he)))
      .map(e => sug({ name: nameFor(e, hebrewUi), category: e.category, unit: e.unit }))
      .slice(0, limit)
  }

  const hebrew = hasHebrew(query) || (hebrewUi && !/[a-z]/.test(query))
  const seen = new Set<string>()
  const out: Suggestion[] = []

  frequent
    .filter(f => {
      const n = normalize(f.name)
      return n.startsWith(query) || n.split(' ').some(w => w.startsWith(query))
    })
    .sort((a, b) => {
      const pa = normalize(a.name).startsWith(query) ? 0 : 1
      const pb = normalize(b.name).startsWith(query) ? 0 : 1
      return pa - pb || b.count - a.count
    })
    .forEach(f => {
      const n = normalize(f.name)
      if (seen.has(n)) return
      seen.add(n)
      const c = findInCatalog(f.name)
      if (c) { seen.add(normalize(c.en)); seen.add(normalize(c.he)) }
      out.push(sug({ name: f.name, category: f.category, unit: f.unit, picture: f.picture, fromHistory: true, inList: inList.has(n) }))
    })

  for (const e of searchCatalog(query, limit * 2)) {
    const en = normalize(e.en)
    const he = normalize(e.he)
    if (seen.has(en) || seen.has(he)) continue
    seen.add(en); seen.add(he)
    out.push(sug({ name: nameFor(e, hebrew), category: e.category, unit: e.unit, inList: inList.has(en) || inList.has(he) }))
  }
  return out.slice(0, limit)
}

export const defaultQuantity = (unit: QtyUnit) => (unit === 'g' || unit === 'ml' ? 500 : 1)

/** Builds a full item from what the user typed, filling in type/unit/picture from history and the catalog. */
export function resolveItem(entry: ParsedEntry, frequent: FrequentItem[], template?: Suggestion): GroceryItem {
  const name = template?.name ?? entry.name
  const key = normalize(name)
  const freq = frequent.find(f => normalize(f.name) === key)
  const cat = findInCatalog(name)
  const category = template?.category ?? freq?.category ?? cat?.category ?? guessCategory(name)
  const unit: QtyUnit =
    entry.unit ?? (entry.quantity != null ? 'unit' : template?.unit ?? freq?.unit ?? cat?.unit ?? 'unit')
  const quantity = entry.quantity ?? defaultQuantity(unit)
  return newItem({ name, category, quantity, unit, picture: template?.picture ?? freq?.picture ?? null })
}

/** Adding something already on the list bumps its amount instead of creating a duplicate. */
export function findDuplicate(items: GroceryItem[], name: string): GroceryItem | undefined {
  const n = normalize(name)
  return items.find(i => normalize(i.name) === n)
}

export function mergeItems(existing: GroceryItem, added: GroceryItem): GroceryItem {
  existing = { ...existing, note: existing.note || added.note }
  // Adding an item that was marked "no need" makes it needed again, with the new amount.
  if (existing.noNeed) return { ...existing, noNeed: false, quantity: added.quantity, unit: added.unit }
  if (existing.unit === added.unit) return { ...existing, quantity: existing.quantity + added.quantity }
  return { ...existing, quantity: added.quantity, unit: added.unit }
}
