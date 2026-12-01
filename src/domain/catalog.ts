import { type Category, type QtyUnit, toCategory, toUnit } from '../model'
import { CATALOG_RAW } from './catalogData'

/** A well-known grocery product, bilingual, with a pre-assigned type. */
export interface CatalogEntry {
  en: string
  he: string
  category: Category
  unit: QtyUnit
}

export const nameFor = (e: CatalogEntry, hebrew: boolean) => (hebrew ? e.he : e.en)

export const hasHebrew = (s: string) => /[֐-׿]/.test(s)

export function normalize(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/׳/g, "'")
    .replace(/״/g, '"')
    .replace(/["'`]/g, '')
    .replace(/\s+/g, ' ')
}

const singular = (s: string) => (s.length > 3 ? s.replace(/es$/, '').replace(/s$/, '') : s)

export const CATALOG: CatalogEntry[] = CATALOG_RAW.split('\n')
  .map(l => l.trim())
  .filter(Boolean)
  .map(line => {
    const p = line.split('|')
    return { en: p[0], he: p[1], category: toCategory(p[2]), unit: p.length > 3 ? toUnit(p[3]) : 'unit' }
  })

/** Popular picks offered on an empty list (one tap to add). */
export const POPULAR: CatalogEntry[] = ['Milk', 'Eggs', 'Bread', 'Tomatoes', 'Cucumbers', 'Bananas', 'Cheese', 'Coffee', 'Toilet paper', 'Water']
  .map(n => CATALOG.find(e => e.en === n))
  .filter((e): e is CatalogEntry => !!e)

/** Exact (normalized) match in either language, allowing simple English plurals. */
export function findInCatalog(name: string): CatalogEntry | undefined {
  const n = normalize(name)
  if (!n) return undefined
  return (
    CATALOG.find(e => normalize(e.en) === n || normalize(e.he) === n) ??
    CATALOG.find(e => singular(normalize(e.en)) === singular(n))
  )
}

/** Ranked prefix/substring search across both languages. */
export function searchCatalog(query: string, limit = 8): CatalogEntry[] {
  const q = normalize(query)
  if (!q) return []
  const scored: [number, CatalogEntry][] = []
  for (const e of CATALOG) {
    const en = normalize(e.en)
    const he = normalize(e.he)
    let score: number | null = null
    if (en === q || he === q) score = 0
    else if (en.startsWith(q) || he.startsWith(q)) score = 1
    else if (en.split(' ').some(w => w.startsWith(q)) || he.split(' ').some(w => w.startsWith(q))) score = 2
    else if (en.includes(q) || he.includes(q)) score = 3
    if (score !== null) scored.push([score, e])
  }
  scored.sort((a, b) => a[0] - b[0] || a[1].en.length - b[1].en.length)
  return scored.slice(0, limit).map(s => s[1])
}

/** Longest catalog name that appears in [normalized] as whole word(s), allowing simple plurals. */
export function containedEntry(normalized: string): CatalogEntry | undefined {
  const words = normalized.split(' ').map(singular)
  const contains = (phrase: string) => {
    const p = phrase.split(' ').map(singular)
    if (!p.length || p.length > words.length) return false
    for (let i = 0; i <= words.length - p.length; i++) {
      if (p.every((w, j) => words[i + j] === w)) return true
    }
    return false
  }
  let best: [string, CatalogEntry] | undefined
  for (const e of CATALOG) {
    for (const phrase of [normalize(e.en), normalize(e.he)]) {
      if (contains(phrase) && (!best || phrase.length > best[0].length)) best = [phrase, e]
    }
  }
  return best?.[1]
}
