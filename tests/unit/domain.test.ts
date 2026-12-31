import { describe, expect, it } from 'vitest'
import { CATALOG, findInCatalog, searchCatalog } from '../../src/domain/catalog'
import { guessCategory, type ParsedEntry, QuickAdd } from '../../src/domain/quickAdd'
import {
  canMarkItems, canTransition, filterTrip, finishPlan, receiptItems, formatQuantity, formatStopwatch, groupByStoreOrder,
  groupForEditing, ITEM_ORDER_MAX, learnItemOrder, onTap, onToggleNotFound, pace, parsePrice, progress, shoppingElapsedMs, stopwatchAfter, tripItems,
} from '../../src/domain/session'
import { isSwipe } from '../../src/domain/swipe'
import { findDuplicate, mergeItems, resolveItem, suggestionsFor } from '../../src/domain/suggestions'
import type { FrequentItem, QtyUnit } from '../../src/model'
import { item, session } from './fixtures'

const parsed = (name: string, quantity: number | null = null, unit: QtyUnit | null = null): ParsedEntry => ({ name, quantity, unit })

describe('stopwatch', () => {
  it('runs only while shopping', () => {
    let s = session({ shoppingStartedAt: null, shoppingElapsedMs: 0 })
    let w = stopwatchAfter(s, 'SHOPPING', 10_000)
    expect(w).toEqual({ startedAt: 10_000, elapsedMs: 0 })
    s = { ...s, shoppingStartedAt: w.startedAt, shoppingElapsedMs: w.elapsedMs }
    expect(stopwatchAfter(s, 'SHOPPING', 50_000)).toEqual({ startedAt: 10_000, elapsedMs: 0 })
    w = stopwatchAfter(s, 'PREPARE', 70_000)
    expect(w).toEqual({ startedAt: null, elapsedMs: 60_000 })
    s = { ...s, shoppingStartedAt: null, shoppingElapsedMs: w.elapsedMs }
    expect(shoppingElapsedMs(s, 999_000)).toBe(60_000)
    w = stopwatchAfter(s, 'SHOPPING', 100_000)
    s = { ...s, shoppingStartedAt: w.startedAt, shoppingElapsedMs: w.elapsedMs }
    expect(stopwatchAfter(s, 'FINISHED', 130_000)).toEqual({ startedAt: null, elapsedMs: 90_000 })
    // Another device's clock running behind never yields negative time.
    expect(shoppingElapsedMs({ ...s, shoppingElapsedMs: 60_000 }, 50_000)).toBe(60_000)
  })
  it('formats', () => {
    expect(formatStopwatch(0)).toBe('0:00')
    expect(formatStopwatch(7_900)).toBe('0:07')
    expect(formatStopwatch(725_000)).toBe('12:05')
    expect(formatStopwatch(3_723_000)).toBe('1:02:03')
    expect(formatStopwatch(-5)).toBe('0:00')
  })
})

describe('shopping speed', () => {
  it('is picked items per minute, once a minute has passed', () => {
    expect(pace(3, 59_000)).toBeNull()
    expect(pace(0, 300_000)).toBeNull()
    expect(pace(3, 60_000)).toBe(3)
    expect(pace(10, 420_000)).toBe(1.4)
  })
})

describe('swiping', () => {
  it('counts a long drag or a hard flick, either way', () => {
    expect(isSwipe(140, 366)).toBe(true)
    expect(isSwipe(-140, 366, 2000)).toBe(true)
    expect(isSwipe(80, 366)).toBe(false)
    expect(isSwipe(-80, 366, 100)).toBe(true)
    expect(isSwipe(80, 366, 400)).toBe(false)
    expect(isSwipe(30, 366, 10)).toBe(false)
  })
})

describe('quick add parser', () => {
  const cases: [string, ParsedEntry][] = [
    ['milk', parsed('Milk')],
    ['2 milk', parsed('Milk', 2)],
    ['3x eggs', parsed('Eggs', 3)],
    ['milk x3', parsed('Milk', 3)],
    ['1.5 kg tomatoes', parsed('Tomatoes', 1.5, 'kg')],
    ['500g cheese', parsed('Cheese', 500, 'g')],
    ['cola 1.5 l', parsed('Cola', 1.5, 'l')],
    ['2,5 kg apples', parsed('Apples', 2.5, 'kg')],
    ['2 חלב', parsed('חלב', 2)],
    ['1 קילו עגבניות', parsed('עגבניות', 1, 'kg')],
    ['ביצים 2 חבילות', parsed('ביצים', 2, 'pack')],
    ['1/2 kg cheese', parsed('Cheese', 0.5, 'kg')],
    ['1½ kg apples', parsed('Apples', 1.5, 'kg')],
    ['six eggs', parsed('Eggs', 6)],
    ['half a dozen eggs', parsed('Eggs', 6)],
    ['חצי קילו גבינה', parsed('גבינה', 0.5, 'kg')],
    ['two kilos of tomatoes', parsed('Tomatoes', 2, 'kg')],
    ['-5 milk', parsed('Milk', 5)],
    ['0 eggs', { ...parsed('Eggs'), badAmount: true }],
    ['99999 apples', { ...parsed('Apples', 99999), badAmount: true }],
  ]
  it.each(cases)('parses %s', (input, expected) => expect(QuickAdd.parseOne(input)).toEqual(expected))
  it('keeps numbers inside names', () => expect(QuickAdd.parseOne('7up').name).toBe('7up'))
  it('splits lines, commas and semicolons', () => {
    const all = QuickAdd.parseAll('milk\n2 bread, eggs;\n\n  ')
    expect(all.map(e => e.name)).toEqual(['Milk', 'Bread', 'Eggs'])
    expect(all[1].quantity).toBe(2)
  })
  it('strips bullets', () => expect(QuickAdd.parseOne('- milk').name).toBe('Milk'))
})

describe('catalog and type guessing', () => {
  it('finds both languages and plurals', () => {
    expect(findInCatalog('milk')?.category).toBe('dairy')
    expect(findInCatalog('חלב')?.category).toBe('dairy')
    expect(findInCatalog('tomato')?.en).toBe('Tomatoes')
  })
  it('ranks prefixes first', () => expect(searchCatalog('ch')[0].en.toLowerCase().startsWith('ch')).toBe(true))
  it('searches Hebrew', () => expect(searchCatalog('עגב').some(e => e.en === 'Tomatoes')).toBe(true))
  it('guesses from catalog, keywords and compound names', () => {
    expect(guessCategory('Pita')).toBe('bakery')
    expect(guessCategory('Goat cheese')).toBe('dairy')
    expect(guessCategory('חזה עוף טרי')).toBe('meat')
    expect(guessCategory('Frozen berries')).toBe('frozen')
    expect(guessCategory('Apple juice')).toBe('drinks')
    expect(guessCategory('עגבניות שרי')).toBe('produce')
    expect(guessCategory('Cherry tomatoes')).toBe('produce')
    expect(guessCategory('Big trash bags')).toBe('household')
    expect(guessCategory('Zzyzx')).toBe('other')
  })
  it('gives every catalog entry a real type', () => {
    expect(CATALOG.length).toBeGreaterThan(100)
    CATALOG.forEach(e => expect(e.category, e.en).not.toBe('other'))
  })
})

describe('suggestions', () => {
  const items = [item({ id: '1', name: 'Milk', category: 'dairy' })]
  const freq = (name: string, p: Partial<FrequentItem> = {}): FrequentItem =>
    ({ name, category: 'dairy', unit: 'unit', picture: null, count: 1, ...p })

  it('offers popular items not on the list when nothing is typed', () => {
    const s = suggestionsFor('', [], items, false)
    expect(s.length).toBeGreaterThan(0)
    expect(s.some(x => x.name === 'Milk')).toBe(false)
  })
  it('prefers history when nothing is typed', () => {
    const s = suggestionsFor('', [freq('Oat milk', { count: 5 })], items, false)
    expect(s.map(x => x.name)).toEqual(['Oat milk'])
    expect(s[0].fromHistory).toBe(true)
  })
  it('matches a typed prefix after an amount', () => expect(suggestionsFor('2 ban', [], [], false)[0].name).toBe('Bananas'))
  it('answers Hebrew in Hebrew', () => expect(suggestionsFor('עגב', [], [], false)[0].name).toBe('עגבניות'))
  it('marks items already on the list', () => expect(suggestionsFor('mil', [], items, false).find(s => s.name === 'Milk')?.inList).toBe(true))
  it('puts history first without duplicates', () => {
    const s = suggestionsFor('mil', [freq('Milk', { unit: 'l', picture: 'http://x/milk.jpg', count: 3 })], [], false)
    expect(s[0].name).toBe('Milk')
    expect(s[0].picture).toBe('http://x/milk.jpg')
    expect(s.filter(x => x.name === 'Milk')).toHaveLength(1)
  })
})

describe('resolving and merging items', () => {
  it('uses the catalog unit', () => {
    const i = resolveItem(parsed('Tomatoes'), [])
    expect([i.category, i.unit, i.quantity]).toEqual(['produce', 'kg', 1])
  })
  it('treats a bare count as units', () => {
    const i = resolveItem(parsed('Milk', 2), [])
    expect([i.unit, i.quantity]).toEqual(['unit', 2])
  })
  it('takes picture and type from history', () => {
    const i = resolveItem(parsed('hummus achla'), [{ name: 'Hummus Achla', category: 'pantry', unit: 'unit', picture: 'data:image/jpeg;base64,AAA', count: 2 }])
    expect(i.category).toBe('pantry')
    expect(i.picture).toBe('data:image/jpeg;base64,AAA')
  })
  it('adds amounts of the same unit, replaces otherwise', () => {
    const a = item({ id: '1', name: 'Milk', quantity: 1 })
    expect(mergeItems(a, { ...a, quantity: 2 }).quantity).toBe(3)
    expect(mergeItems(a, { ...a, quantity: 2, unit: 'l' }).unit).toBe('l')
  })
  it('re-needs a "no need" item with the new amount', () => {
    const a = item({ id: '1', name: 'Milk', quantity: 2, noNeed: true })
    expect(mergeItems(a, { ...a, quantity: 3, noNeed: false })).toMatchObject({ noNeed: false, quantity: 3 })
  })
  it('finds duplicates ignoring case and spaces', () => expect(findDuplicate([item({ id: '1', name: 'Milk' })], ' milk ')?.id).toBe('1'))
})

describe('trips', () => {
  const items = [
    item({ id: 'a', name: 'Milk', category: 'dairy', quantity: 2 }),
    item({ id: 'b', name: 'Bread', category: 'bakery' }),
    item({ id: 'c', name: 'Apples', category: 'produce', quantity: 5 }),
    item({ id: 'd', name: 'Bananas', category: 'produce' }),
    item({ id: 'e', name: 'Soap', category: 'personal' }),
    item({ id: 'f', name: 'Cola', category: 'drinks', noNeed: true }),
  ]
  const s = session({ listId: 'L1', itemStates: { a: 'PICKED', b: 'NOT_FOUND', c: 'PICKED' }, pickedQty: { c: 4 } })
  const rows = tripItems([{ session: s, items }])

  it('leaves "no need" items out of the trip', () => {
    expect(tripItems([{ session: s, items }], true).map(r => r.item.name)).toEqual(['Cola'])
    expect(rows.map(r => r.item.name)).not.toContain('Cola')
    expect(rows).toHaveLength(5)
    expect(rows.find(r => r.item.id === 'c')).toMatchObject({ key: 'L1/c', state: 'PICKED', pickedQty: 4 })
  })
  it('groups by store order, unknown types last', () => {
    const g = groupByStoreOrder(rows, ['bakery', 'dairy', 'produce'], r => r.item)
    expect(g.map(x => x.category)).toEqual(['bakery', 'dairy', 'produce', 'personal'])
    expect(g[2].items.map(r => r.item.name)).toEqual(['Apples', 'Bananas'])
    expect(groupForEditing(items)[0].category).toBe('produce')
  })
  it('orders items within a type by what the store remembers, the rest A-Z after them', () => {
    const more = [...rows, ...tripItems([{ session: s, items: [item({ id: 'g', name: 'Cherries', category: 'produce' })] }])]
    const g = groupByStoreOrder(more, ['produce'], r => r.item, { bananas: 0.2, cherries: 0.9 })
    expect(g[0].items.map(r => r.item.name)).toEqual(['Bananas', 'Cherries', 'Apples'])
  })
  it('counts not found as done', () => {
    const p = progress(rows)
    expect(p).toMatchObject({ total: 5, picked: 2, notFound: 1, done: 3, remaining: 2 })
    expect(p.fraction).toBeCloseTo(0.6)
  })
  it('filters by name and type', () => {
    expect(filterTrip(rows, 'ban', new Set()).map(r => r.item.name)).toEqual(['Bananas'])
    expect(filterTrip(rows, '', new Set(['produce']))).toHaveLength(2)
  })
  it('merges several lists into one trip', () => {
    const s2 = session({ listId: 'L2', itemStates: { x: 'PICKED' } })
    const all = tripItems([{ session: s, items }, { session: s2, items: [item({ id: 'x', name: 'Milk', category: 'dairy' })] }])
    expect(all).toHaveLength(6)
    expect(all.filter(r => r.item.name === 'Milk').map(r => r.key)).toEqual(['L1/a', 'L2/x'])
    expect(progress(all).picked).toBe(3)
  })
  it('handles bought items by finish mode, keeping what was only partly taken', () => {
    expect(finishPlan(rows, 'keep')).toEqual({ deleteIds: [], noNeedIds: [], reduce: [] })
    expect(finishPlan(rows, 'remove')).toEqual({ deleteIds: ['a'], noNeedIds: [], reduce: [{ id: 'c', quantity: 1 }] })
    expect(finishPlan(rows, 'noNeed')).toEqual({ deleteIds: [], noNeedIds: ['a'], reduce: [{ id: 'c', quantity: 1 }] })
  })
  it('lists only what was bought on the receipt, with the amount actually taken', () => {
    expect(receiptItems(rows)).toEqual([
      { name: 'Milk', category: 'dairy', quantity: 2, unit: 'unit' },
      { name: 'Apples', category: 'produce', quantity: 4, unit: 'unit' },
    ])
  })
  it('cycles item states', () => {
    expect(onTap('NOT_PICKED')).toBe('PICKED')
    expect(onTap('PICKED')).toBe('NOT_PICKED')
    expect(onTap('NOT_FOUND')).toBe('PICKED')
    expect(onToggleNotFound('PICKED')).toBe('NOT_FOUND')
    expect(onToggleNotFound('NOT_FOUND')).toBe('NOT_PICKED')
  })
  it('allows only valid state moves', () => {
    expect(canTransition('PREPARE', 'SHOPPING')).toBe(true)
    expect(canTransition('PREPARE', 'FINISHED')).toBe(false)
    expect(canTransition('SHOPPING', 'FINISHED')).toBe(true)
    expect(canTransition('FINISHED', 'SHOPPING')).toBe(false)
    expect(canMarkItems('PREPARE')).toBe(false)
    expect(canMarkItems('SHOPPING')).toBe(true)
  })
  it('formats amounts and parses prices', () => {
    expect([formatQuantity(2), formatQuantity(1.5), formatQuantity(0.25)]).toEqual(['2', '1.5', '0.25'])
    expect(parsePrice('123,50')).toBeCloseTo(123.5)
    expect(parsePrice('₪99.90')).toBeCloseTo(99.9)
    expect(parsePrice('')).toBeNull()
    expect(parsePrice('1,234.50')).toBe(1234.5)
    expect(parsePrice('120 ₪')).toBe(120)
    for (const bad of ['12o', '1o5', 'abc', '-5', '1.2.3']) expect(parsePrice(bad)).toBeUndefined()
  })
})

describe('picture search parsing', () => {
  it('builds Open Food Facts image URLs from product codes', async () => {
    const { parseOpenFoodFacts, parseWikimedia, safePicture } = await import('../../src/data/images')
    const r = parseOpenFoodFacts({ hits: [
      { code: '9300675057899', images: { selected: { front: { en: { rev: 59 } } } } },
      { code: '1040152618769', images: { selected: {} } },
      { code: '12345678', images: { selected: { front: { he: { rev: 3 } } } } },
    ] })
    expect(r.map(x => x.thumbUrl)).toEqual([
      'https://images.openfoodfacts.org/images/products/930/067/505/7899/front_en.59.200.jpg',
      'https://images.openfoodfacts.org/images/products/12345678/front_he.3.200.jpg',
    ])
    expect(parseWikimedia({ query: { pages: {
      a: { index: 2, imageinfo: [{ thumburl: 'https://u/2.jpg', url: 'https://u/2.jpg' }] },
      b: { index: 1, imageinfo: [{ thumburl: 'https://u/1.png', url: 'https://u/1.png' }] },
      c: { index: 0, imageinfo: [{ thumburl: 'https://u/x.svg', url: 'https://u/x.svg' }] },
    } } }).map(x => x.thumbUrl)).toEqual(['https://u/1.png', 'https://u/2.jpg'])
    expect(safePicture('javascript:alert(1)')).toBeNull()
    expect(safePicture('data:image/svg+xml;base64,AAA')).toBeNull()
    expect(safePicture('data:image/jpeg;base64,AAA=')).toBe('data:image/jpeg;base64,AAA=')
  })
})

describe('learning where items are in a store', () => {
  const items = ['Milk', 'Bread', 'Eggs', 'Soap'].map((name, i) => item({ id: `i${i}`, name }))
  const tripAt = (pickedAt: Record<string, number>, states: Record<string, 'PICKED' | 'NOT_FOUND'> = {}) => tripItems([{
    session: session({ itemStates: { ...Object.fromEntries(Object.keys(pickedAt).map(k => [k, 'PICKED' as const])), ...states }, pickedAt }),
    items,
  }])

  it('records the order items were picked in, from 0 to 1', () => {
    const rows = tripAt({ i0: 300, i1: 100, i2: 200 }, { i3: 'NOT_FOUND' })
    expect(learnItemOrder({}, rows)).toEqual({ bread: 0, eggs: 0.5, milk: 1 })
  })
  it('blends a new trip into what it remembered, keeping items not bought this time', () => {
    const learned = learnItemOrder({ milk: 0, bread: 1, soap: 0.3 }, tripAt({ i0: 2, i1: 1 }))
    expect(learned.soap).toBe(0.3)
    expect(learned.milk).toBeCloseTo(0.6)
    expect(learned.bread).toBeCloseTo(0.4)
  })
  it('learns nothing from fewer than two picks', () => {
    const prev = { milk: 0.5 }
    expect(learnItemOrder(prev, tripAt({ i0: 1 }))).toBe(prev)
  })
  it('ignores a pick time left on an item that is no longer picked', () => {
    const rows = tripAt({ i0: 1, i1: 2, i2: 3 }, { i2: 'NOT_FOUND' })
    expect(Object.keys(learnItemOrder({}, rows)).sort()).toEqual(['bread', 'milk'])
  })
  it('forgets items not seen lately once it remembers too many', () => {
    const prev = Object.fromEntries(Array.from({ length: ITEM_ORDER_MAX }, (_, i) => [`old${i}`, 0.5]))
    const learned = learnItemOrder(prev, tripAt({ i0: 1, i1: 2 }))
    expect(Object.keys(learned)).toHaveLength(ITEM_ORDER_MAX)
    expect(learned).toMatchObject({ milk: 0, bread: 1 })
  })
})
