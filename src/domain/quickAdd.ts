import type { Category, QtyUnit } from '../model'
import { containedEntry, findInCatalog, normalize, searchCatalog } from './catalog'

export interface ParsedEntry {
  name: string
  quantity: number | null
  unit: QtyUnit | null
}

const UNIT_WORDS: [string, QtyUnit][] = (
  [
    ['kilograms', 'kg'], ['kilogram', 'kg'], ['kilo', 'kg'], ['kgs', 'kg'], ['kg', 'kg'],
    ['ק"ג', 'kg'], ['ק״ג', 'kg'], ['קג', 'kg'], ['קילו', 'kg'],
    ['grams', 'g'], ['gram', 'g'], ['gr', 'g'], ['g', 'g'], ['גרם', 'g'],
    ['milliliters', 'ml'], ['ml', 'ml'], ['מ"ל', 'ml'], ['מ״ל', 'ml'],
    ['liters', 'l'], ['liter', 'l'], ['litres', 'l'], ['litre', 'l'], ['l', 'l'], ['ליטר', 'l'], ['ליטרים', 'l'],
    ['packs', 'pack'], ['pack', 'pack'], ['pkg', 'pack'], ['חבילות', 'pack'], ['חבילה', 'pack'],
    ['pcs', 'unit'], ['pc', 'unit'], ['units', 'unit'], ['unit', 'unit'], ['יחידות', 'unit'], ['יח', 'unit'], ["יח'", 'unit'],
  ] as [string, QtyUnit][]
).sort((a, b) => b[0].length - a[0].length)

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const UNIT_ALT = UNIT_WORDS.map(u => escape(u[0])).join('|')
const NUM = '(\\d+(?:[.,]\\d+)?)'

// "2 milk", "2x milk", "1.5 kg tomatoes", "500g cheese"
const LEADING = new RegExp(`^${NUM}\\s*(?:[x×*])?\\s*(?:(${UNIT_ALT})\\.?)?\\s+(.+)$`, 'i')
// "milk 2", "milk x2", "tomatoes 1.5kg"
const TRAILING = new RegExp(`^(.+?)\\s+(?:[x×*]\\s*)?${NUM}\\s*(?:(${UNIT_ALT})\\.?)?$`, 'i')

/**
 * Parses free text typed in the quick-add bar, e.g. "2 milk", "milk x3", "1.5 kg tomatoes",
 * "500g cheese", "חלב 2". Several entries can be separated by new lines, commas or semicolons.
 */
export const QuickAdd = {
  split(input: string): string[] {
    return input.split(/[\n,;،]/).map(s => s.trim()).filter(Boolean)
  },

  parseAll(input: string): ParsedEntry[] {
    return QuickAdd.split(input).map(QuickAdd.parseOne).filter(e => e.name.trim() !== '')
  },

  parseOne(text: string): ParsedEntry {
    const t = text.trim().replace(/\s+/g, ' ')
    let m = LEADING.exec(t)
    if (m) return { name: cleanName(m[3]), quantity: num(m[1]), unit: unitOf(m[2]) }
    m = TRAILING.exec(t)
    if (m) return { name: cleanName(m[1]), quantity: num(m[2]), unit: unitOf(m[3]) }
    return { name: cleanName(t), quantity: null, unit: null }
  },
}

function num(s: string): number | null {
  const n = Number(s.replace(',', '.'))
  return Number.isFinite(n) && n > 0 ? n : null
}

function unitOf(s: string | undefined): QtyUnit | null {
  if (!s) return null
  const n = s.toLowerCase()
  return UNIT_WORDS.find(u => u[0].toLowerCase() === n)?.[1] ?? null
}

function cleanName(s: string): string {
  const n = s.trim().replace(/^[-–•*]+|[-–•*]+$/g, '').trim()
  return n.charAt(0).toUpperCase() + n.slice(1)
}

const KEYWORDS: [Category, string[]][] = [
  ['frozen', ['frozen', 'קפוא', 'ice cream', 'גלידה']],
  ['dairy', ['milk', 'cheese', 'yogurt', 'yoghurt', 'butter', 'cream', 'חלב', 'גבינ', 'יוגורט', 'חמאה', 'שמנת', 'מעדן', 'קוטג']],
  ['meat', ['chicken', 'beef', 'meat', 'steak', 'fish', 'salmon', 'turkey', 'lamb', 'עוף', 'בשר', 'סטייק', 'דג', 'סלמון', 'הודו', 'כבש', 'קבב']],
  ['bakery', ['bread', 'bun', 'bagel', 'pita', 'cake', 'לחם', 'פית', 'לחמני', 'עוג', 'בייגל', 'מאפה']],
  ['drinks', ['juice', 'water', 'soda', 'cola', 'beer', 'wine', 'drink', 'מיץ', 'מים', 'שתיי', 'בירה', 'יין', 'משקה']],
  ['snacks', ['chocolate', 'chips', 'candy', 'snack', 'cookie', 'biscuit', 'שוקולד', 'חטיף', 'ממתק', 'עוגי', 'ביסקוויט']],
  ['breakfast', ['coffee', 'tea', 'cereal', 'granola', 'oat', 'קפה', 'תה', 'דגני', 'גרנולה']],
  ['spices', ['sauce', 'spice', 'salt', 'pepper', 'rotev', 'רוטב', 'תבלין', 'מלח']],
  ['pantry', ['rice', 'pasta', 'noodle', 'flour', 'sugar', 'oil', 'can', 'beans', 'אורז', 'פסטה', 'קמח', 'סוכר', 'שמן', 'שימור', 'אטריות', 'שעועית']],
  ['household', ['paper', 'detergent', 'clean', 'bags', 'foil', 'bleach', 'נייר', 'ניקוי', 'אקונומיקה', 'שקיות', 'כביסה', 'מטהר']],
  ['personal', ['shampoo', 'soap', 'tooth', 'deodorant', 'razor', 'lotion', 'שמפו', 'סבון', 'שיניים', 'דאודורנט', 'קרם', 'סכין גילוח']],
  ['baby', ['diaper', 'baby', 'wipes', 'חיתול', 'תינוק', 'מגבונים', 'מטרנה']],
  ['pets', ['dog', 'cat', 'pet', 'כלב', 'חתול']],
  ['produce', ['fruit', 'vegetable', 'salad', 'apple', 'berry', 'פרי', 'ירק', 'סלט', 'תפוח']],
]

/** Picks a grocery type for a free-text name. */
export function guessCategory(name: string): Category {
  const exact = findInCatalog(name)
  if (exact) return exact.category
  const n = normalize(name)
  if (!n) return 'other'
  for (const [cat, words] of KEYWORDS) if (words.some(w => n.includes(w))) return cat
  // Compound names containing a known product as whole words: "cherry tomatoes", "עגבניות שרי".
  const contained = containedEntry(n)
  if (contained) return contained.category
  const e = searchCatalog(n, 1)[0]
  if (e) {
    const en = normalize(e.en)
    const he = normalize(e.he)
    if (en.startsWith(n) || he.startsWith(n) || n.startsWith(en) || n.startsWith(he)) return e.category
  }
  return 'other'
}
