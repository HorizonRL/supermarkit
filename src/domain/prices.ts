import type { GroceryItem, QtyUnit } from '../model'
import { findInCatalog } from './catalog'

/** The daily price index built by scripts/prices/build_index.py. */
export interface PriceIndexFile {
  v: number
  updated: string
  chains: { id: string; name: string; stores: number }[]
  /** [code, name, size, sizeUnit, weighted(0|1), price per chain (null = not sold)...] */
  products: (string | number | null)[][]
}

export interface Product {
  code: string
  name: string
  size: number
  sizeUnit: string
  weighted: boolean
  /** Typical (median) price per chain, in the index's chain order; null where not sold. */
  prices: (number | null)[]
  /** Normalized words of the name, and their stems, for matching. */
  words: string[]
  stems: string[]
  sold: number
}

export interface PriceIndex {
  updated: string
  chains: { id: string; name: string; stores: number }[]
  products: Product[]
  byCode: Map<string, Product>
}

export function loadIndex(f: PriceIndexFile): PriceIndex {
  const products = f.products.map(r => {
    const prices = r.slice(5).map(p => (typeof p === 'number' && p > 0 ? p : null))
    const name = String(r[1])
    return {
      code: String(r[0]), name, size: Number(r[2]) || 0, sizeUnit: String(r[3] ?? ''), weighted: r[4] === 1,
      prices, words: words(name), stems: stemsOf(name), sold: prices.filter(p => p != null).length,
    }
  })
  return { updated: f.updated, chains: f.chains, products, byCode: new Map(products.map(p => [p.code, p])) }
}

// ---------- Text matching ----------
const FINAL: Record<string, string> = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' }

/** Lowercase, drop quotes/geresh and punctuation, split numbers from letters ("3%" stays a word). */
export function words(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[׳״"'`]/g, '')
    .replace(/[ךםןףץ]/g, c => FINAL[c])
    .replace(/(\d)([^\d.,%\s])/g, '$1 $2')
    .replace(/([^\d\s.,])(\d)/g, '$1 $2')
    .split(/[^\p{L}\p{N}%]+/u)
    .filter(Boolean)
}

/** A rough Hebrew/English stem so "עגבניות" ~ "עגבניה" and "tomatoes" ~ "tomato". */
export function stem(w: string): string {
  if (w.length <= 3 || /\d/.test(w)) return w
  return w.replace(/(יות|ימ|ות|ה|ת|es|s)$/u, '')
}

const stemsOf = (s: string) => words(s).map(stem)

/**
 * Default products for staples whose plain name is ambiguous across thousands of products
 * ("חלב" also matches chocolate and lactose-free milk; "ביצים" matches a Kinder egg).
 */
const STAPLES: Record<string, string> = {
  'חלב': 'חלב 3% 1 ל',
  'ביצים': 'ביצים 12',
  'לחם': 'לחם אחיד',
  'קמח': 'קמח לבן 1',
  'סוכר': 'סוכר לבן 1',
  'שמן': 'שמן קנולה 1 ל',
  'אורז': 'אורז פרסי 1',
  'ריבה': 'ריבת תות',
  'מלח': 'מלח שולחן',
  'קולה': 'קוקה קולה 1.5 ליטר',
  'מים': 'מים מינרליים 6',
  'תפוחים': 'תפוח עץ',
  'עוף': 'עוף שלם טרי',
  'עוף שלם': 'עוף שלם טרי',
  'טונה': 'טונה בשמן',
  // What the chains call it.
  'טונה בקופסה': 'טונה בשמן',
  'תירס בקופסה': 'גרעיני תירס',
  'סבון כלים': 'נוזל כלים',
  'נייר אלומיניום': 'רדיד אלומיניום',
  'אוכל לכלבים': 'מזון יבש לכלב',
  'אוכל לחתולים': 'מזון יבש לחתול',
  'תרד': 'עלי תרד',
  // Everyday English names that aren't in the catalog.
  'tuna': 'טונה בשמן',
  'chicken': 'עוף שלם טרי',
  'dish soap': 'נוזל כלים',
}

/** Hebrew name for matching: catalog translation of an English name, else the name as typed. */
export function queryFor(item: Pick<GroceryItem, 'name'>): string {
  const he = findInCatalog(item.name)?.he ?? item.name
  return STAPLES[he.trim().toLowerCase()] ?? he
}

/** Greens sold by the bunch or bag; by weight the chains only have them dried. */
const BUNCHES = new Set(['Lettuce', 'Parsley', 'Cilantro', 'Dill', 'Mint', 'Spinach'])

/** Loose fruit, vegetables and meat are sold by weight under each chain's own code: match them per chain. */
export const isLoose = (item: Pick<GroceryItem, 'name' | 'category' | 'unit'>) =>
  (item.category === 'produce' && !BUNCHES.has(findInCatalog(item.name)?.en ?? '')) || (item.category === 'meat' && (item.unit === 'kg' || item.unit === 'g'))

const SIZE_WORDS = new Set(['ל', 'ליטר', 'מל', 'מיליליטר', 'ג', 'גר', 'גרם', 'קג', 'ק', 'קילו', 'יח', 'יחידות', 'מ', 'סמ', 'x', 'g', 'ml', 'l', 'kg'])

const DIFFERENT = new Set(['למאור', 'להדלקה', 'כבושימ', 'כבוש', 'כבוש', 'במלח', 'רוטב', 'מרק', 'מיצ', 'ציפס', 'ממרח', 'לתינוק', 'לתינוקות', 'תרסיס', 'אבקת', 'טעמ',
  'בטעמ', 'ממולא', 'יבש', 'מיובש', 'קלוי', 'בורקס', 'שניצל', 'סלט', 'חטיפ', 'שטיחימ', 'שקדימ'].map(w => w.replace(/(יות|ימ|ות|ה|ת)$/u, '')))

/** What may follow a word and leave it the same word. Anything else is another product: "פסטה" is not "פסטרמה". */
const ENDING = /^(?:י|ימ|ות|יות|ה|ת|ית|s|es)$/

const wordMatches = (q: string, s: string) => {
  const [short, long] = q.length < s.length ? [q, s] : [s, q]
  return short === long || (short.length >= 3 && long.startsWith(short) && ENDING.test(long.slice(short.length)))
}

interface Query { asked: string[]; q: string[] }
const toQuery = (s: string): Query => ({ asked: words(s), q: stemsOf(s) })

/** The name says it's something else than asked: lamp oil, pickled cucumbers, dried apples. */
const isDifferent = (q: string[], p: Product) => p.stems.some(s => DIFFERENT.has(s) && !q.includes(s))

/**
 * How well a product matches a query (higher is better), or null if it lacks a query word.
 * Prefers names that start with the query and add few other words (the plain product over its
 * variants), products sold in more chains, and loose produce for items bought by weight.
 */
export function matchScore({ asked, q }: Query, p: Product, loose: boolean, typing = false): number | null {
  if (!q.length) return null
  // While [typing] a search, the start of a word is enough.
  for (const w of q) if (!p.stems.some(s => wordMatches(w, s) || (typing && s.startsWith(w)))) return null
  let score = p.sold * 2
  if (p.stems[0] && wordMatches(q[0], p.stems[0])) score += 12
  // Stems can meet by accident ("שמן" and "שמנת"): the word itself counts for more.
  score -= asked.filter(w => !p.words.includes(w)).length * 8
  const extra = p.stems.filter(s => !/\d/.test(s) && !SIZE_WORDS.has(s) && !q.some(w => wordMatches(w, s))).length
  score -= extra * 5
  // Words that turn a product into something else ("olive oil" vs lamp oil, cucumbers vs pickles).
  if (isDifferent(q, p)) score -= 12
  if (loose) score += p.weighted ? 15 : -15
  else if (p.weighted) score -= 4
  return score
}

export function searchProducts(index: PriceIndex, query: string, limit = 30, loose = false, typing = false): Product[] {
  const q = toQuery(query)
  const scored: [number, Product][] = []
  for (const p of index.products) {
    const s = matchScore(q, p, loose, typing)
    if (s != null) scored.push([s, p])
  }
  return scored.sort((a, b) => b[0] - a[0] || a[1].name.length - b[1].name.length).slice(0, limit).map(x => x[1])
}

// ---------- Amounts ----------
const KG = /ק"?ג|קילו|kg/i
const GRAM = /גרם|גר|^g$|gram/i
const LITER = /ליטר|^ל$|^l$|liter|litre/i
const ML = /מ"?ל|מיליליטר|ml/i

/** The product's package size in kg or liters (null when it's counted in units or unknown). */
function packageBase(p: Product): number | null {
  if (!p.size) return null
  const u = p.sizeUnit.replace(/[׳״]/g, '"')
  if (ML.test(u)) return p.size / 1000
  if (LITER.test(u)) return p.size
  if (KG.test(u)) return p.size
  if (GRAM.test(u)) return p.size / 1000
  return null
}

const toBase = (q: number, u: QtyUnit): number | null =>
  u === 'kg' || u === 'l' ? q : u === 'g' || u === 'ml' ? q / 1000 : null

/** Loose produce counted in units ("6 bananas") is priced by an assumed weight per piece. */
export const KG_PER_PIECE = 0.2
const HEAVY: [RegExp, number][] = [[/אבטיח/, 5], [/עוף.*שלם/, 1.5], [/מלון|כרוב/, 1.2]]
const pieceKg = (p: Product) => HEAVY.find(([name]) => name.test(p.name))?.[1] ?? KG_PER_PIECE

/**
 * What [item] costs as [p] at one price: weighted products are priced per kg; packaged products are
 * bought in whole packages, enough to cover the amount ("3 L of milk" = three 1 L cartons).
 */
export function lineCost(item: Pick<GroceryItem, 'quantity' | 'unit'>, p: Product, price: number): { cost: number; approx: boolean } {
  const base = toBase(item.quantity, item.unit)
  if (p.weighted) {
    if (base != null) return { cost: price * base, approx: false }
    return { cost: price * item.quantity * pieceKg(p), approx: true }
  }
  if (base != null) {
    const pkg = packageBase(p)
    if (pkg) return { cost: price * Math.max(1, Math.ceil(base / pkg - 1e-9)), approx: false }
    return { cost: price, approx: true }
  }
  // Six eggs are half a carton, not six cartons.
  const perPackage = item.unit === 'unit' && /^ביצים/.test(p.name) ? 12 : 1
  return { cost: price * Math.max(1, Math.ceil(Math.round(item.quantity) / perPackage)), approx: false }
}

// ---------- Comparing a list ----------
export interface ItemQuote {
  item: GroceryItem
  /** The product compared across chains (the saved choice, or the best automatic match). */
  product: Product | null
  /** True when the user picked the product. */
  chosen: boolean
  /** The automatic match may well be another product, so it's left out of the totals until the user checks it. */
  unsure: boolean
  /** Per chain: what was priced there (the same product, or that chain's closest one), or null. */
  perChain: ({ product: Product; cost: number; similar: boolean; approx: boolean } | null)[]
}

export interface ChainTotal {
  chain: { id: string; name: string }
  index: number
  /** Priced items plus estimates for the missing ones, so chains compare fairly. */
  total: number
  priced: number
  /** Items this chain doesn't carry, counted at the other chains' average price. */
  estimated: number
}

/** How much worse than the best match a chain's substitute may score before it counts as "not found". */
const FALLBACK_SLACK = 4

/** The same product never differs this much between chains: they were matched to different things. */
const MAX_SPREAD = 4

/** Prices one item at every chain. */
export function quoteItem(index: PriceIndex, item: GroceryItem): ItemQuote {
  const loose = isLoose(item)
  const saved = item.barcode ? index.byCode.get(item.barcode) ?? null : null
  // Best matches first; chains that don't sell the chosen product get their own closest match.
  const q = toQuery(queryFor(item))
  const candidates = searchProducts(index, queryFor(item), 60, loose)
  const product = saved ?? candidates[0] ?? null
  const score = (c: Product) => matchScore(q, c, loose) ?? -Infinity
  const best = candidates[0] ? score(candidates[0]) : 0
  const perChain = index.chains.map((_, ci) => {
    let p: Product | null = null
    let similar = false
    if (product && product.prices[ci] != null && (saved || !loose)) p = product
    else {
      // A chain without the chosen product gets its own closest match, if it's nearly as good;
      // a poor match ("olive oil" -> lamp oil) is worse than "not found".
      const floor = best - FALLBACK_SLACK
      const own = candidates.filter(c => c.prices[ci] != null && (!loose || c.weighted) && (saved || score(c) >= floor))
      p = own[0] ?? null
      if (p && loose) {
        // Loose produce: the chain's own item, cheapest among the equally good names.
        const top = score(p)
        p = own.filter(c => score(c) === top).sort((x, y) => x.prices[ci]! - y.prices[ci]!)[0]
      }
      similar = p != null && !loose && p !== product
    }
    if (!p) return null
    const { cost, approx } = lineCost(item, p, p.prices[ci]!)
    return { product: p, cost: Math.round(cost * 100) / 100, similar, approx }
  })
  const costs = perChain.flatMap(c => (c ? [c.cost] : []))
  const unsure = !saved && !!product && (
    !product.stems[0] || !wordMatches(q.q[0], product.stems[0]) || isDifferent(q.q, product)
    || (loose && !product.weighted) || Math.max(...costs) > Math.min(...costs) * MAX_SPREAD
  )
  return { item, product, chosen: !!saved, unsure, perChain }
}

/**
 * Totals per chain, cheapest first. An item a chain doesn't carry is counted at the average of the
 * chains that do, so a chain never looks cheaper just because it's missing things.
 */
export function compareList(index: PriceIndex, all: ItemQuote[]): ChainTotal[] {
  const quotes = all.filter(q => !q.unsure)
  const avg = quotes.map(q => {
    const costs = q.perChain.filter(c => c != null).map(c => c!.cost)
    return costs.length ? costs.reduce((x, y) => x + y, 0) / costs.length : null
  })
  const totals = index.chains.map((chain, i) => {
    let total = 0
    let priced = 0
    let estimated = 0
    quotes.forEach((q, qi) => {
      const c = q.perChain[i]
      if (c) { total += c.cost; priced++ } else if (avg[qi] != null) { total += avg[qi]!; estimated++ }
    })
    return { chain, index: i, total: Math.round(total * 100) / 100, priced, estimated }
  })
  return totals.sort((a, b) => a.total - b.total)
}
