import { describe, expect, it } from 'vitest'
import { compareList, lineCost, loadIndex, quoteItem, searchProducts, stem, words } from '../../src/domain/prices'
import { newItem } from '../../src/model'

// Chains: A, B, C. Prices are per package, or per kg for weighted (loose) products.
const index = loadIndex({
  v: 1,
  updated: '2026-12-05T03:30+00:00',
  chains: [{ id: 'a', name: 'A', stores: 3 }, { id: 'b', name: 'B', stores: 3 }, { id: 'c', name: 'C', stores: 3 }],
  products: [
    ['7290000042015', 'חלב 3% מהדרין שקית 1 ל', 1, 'ליטר', 0, 6.4, 6.3, 6.5],
    ['7290000099999', 'חלב נטול לקטוז מועשר', 1, 'ליטר', 0, 8, 7.5, 8.2],
    ['7290000011111', 'שוקולד חלב 100 גרם', 100, 'גרם', 0, 6, 5, 7],
    ['a:46', 'מלפפון', 1, 'קילוגרם', 1, 6.9, null, null],
    ['b:101', 'מלפפון', 1, 'קילוגרם', 1, null, 4.9, null],
    ['7290002057369', 'מלפפון במלח 10-12 540גרם', 540, 'גרם', 0, 10.5, 8.6, 9.9],
    ['7290000207438', 'שמן זית קלאסי 500 מ"ל', 500, 'מ"ל', 0, 33.9, 24.9, null],
    ['7290000207439', 'שמן זית למאור 1 ליטר', 1, 'ליטר', 0, null, null, 14.9],
    ['1001', 'פסטרמה הודו 200 גרם', 200, 'גרם', 0, 20, 20, 20],
    ['1002', 'פסטה לבבות 400 גרם', 400, 'גרם', 0, 7.9, 7.9, null],
    ['1003', 'סוכרלוז נוזל', 1, '', 0, 28, 22, 24],
    ['1004', 'סוכר לבן 1 ק"ג', 1, 'קילוגרם', 0, 4.9, 4.9, 5.5],
    ['1005', 'שמנת לבישול 1 ל', 1, 'ליטר', 0, 9, 9, 9],
    ['1006', 'שמן קנולה 1 ל', 1, 'ליטר', 0, 14.9, 14.9, null],
    ['1007', 'שמפו שטיחים 1 ל', 1, 'ליטר', 0, 30, 30, 30],
    ['1008', 'שמפו קלאסי 600 מ"ל', 600, 'מ"ל', 0, 19, 18, null],
    ['1009', 'קמח שקדים 200 גרם', 200, 'גרם', 0, 20, 20, 20],
    ['1010', 'קמח לבן 1 ק"ג', 1, 'קילוגרם', 0, 6, 8, null],
    ['1011', 'טונה בשמן 4*160 ג', 640, 'גרם', 0, 26, 25, 25],
    ['1012', 'נוזל כלים לימון 1 ליטר', 1, 'ליטר', 0, 16, 14, null],
    ['1013', 'עוף שלם טרי', 1, 'קילוגרם', 1, 30, 28, null],
    ['1014', 'אננס משומר', 1, '', 0, 5, 50, null],
  ],
})

describe('price index matching', () => {
  it('normalizes Hebrew words and stems', () => {
    expect(words('קוטג׳ 5%250ג')).toEqual(['קוטג', '5%', '250', 'ג'])
    expect(stem(words('מלפפונים')[0])).toBe(stem(words('מלפפון')[0]))
  })
  it('prefers the plain product over its variants and other products', () => {
    expect(searchProducts(index, 'חלב')[0].name).toBe('חלב 3% מהדרין שקית 1 ל')
  })
  it('matches English catalog names through their Hebrew name', () => {
    const q = quoteItem(index, newItem({ name: 'Milk', quantity: 2, unit: 'unit', category: 'dairy' }))
    expect(q.product?.code).toBe('7290000042015')
    expect(q.perChain.map(c => c?.cost)).toEqual([12.8, 12.6, 13])
  })
  it("prices loose produce with each chain's own item, by weight", () => {
    const q = quoteItem(index, newItem({ name: 'מלפפונים', quantity: 2, unit: 'kg', category: 'produce' }))
    expect(q.perChain.map(c => c?.cost ?? null)).toEqual([13.8, 9.8, null])
    expect(q.perChain[0]?.product.name).toBe('מלפפון')
  })
  it("counts a chain's poor substitute as not found", () => {
    const q = quoteItem(index, newItem({ name: 'שמן זית', quantity: 1, unit: 'l', category: 'pantry' }))
    expect(q.perChain[2]).toBeNull()
  })
  it.each([
    ['Pasta', 'פסטה לבבות 400 גרם'], ['Sugar', 'סוכר לבן 1 ק"ג'], ['Oil', 'שמן קנולה 1 ל'], ['Shampoo', 'שמפו קלאסי 600 מ"ל'],
    ['Flour', 'קמח לבן 1 ק"ג'], ['tuna', 'טונה בשמן 4*160 ג'], ['Chicken', 'עוף שלם טרי'], ['Dish soap', 'נוזל כלים לימון 1 ליטר'], ['סוכר', 'סוכר לבן 1 ק"ג'],
  ])('finds the everyday product for %s', (name, product) => {
    const q = quoteItem(index, newItem({ name, quantity: 1, unit: 'unit' }))
    expect([q.product?.name, q.unsure]).toEqual([product, false])
  })
  it('leaves a doubtful match out of the totals until the user chooses', () => {
    const doubtful = quoteItem(index, newItem({ name: 'אננס' })) // Ten times the price at another chain.
    expect(doubtful.unsure).toBe(true)
    expect(compareList(index, [doubtful]).map(t => t.total)).toEqual([0, 0, 0])
    expect(quoteItem(index, newItem({ name: 'אננס', barcode: '1014' })).unsure).toBe(false)
  })
  it('finds products by the start of a word while searching by hand', () => {
    expect(searchProducts(index, 'קנו', 5, false, true)[0].name).toBe('שמן קנולה 1 ל')
    expect(searchProducts(index, 'קנו')).toEqual([])
  })
  it('uses the product the user chose', () => {
    const q = quoteItem(index, newItem({ name: 'חלב', quantity: 1, unit: 'unit', category: 'dairy', barcode: '7290000099999' }))
    expect(q.chosen).toBe(true)
    expect(q.perChain.map(c => c?.cost)).toEqual([8, 7.5, 8.2])
  })
})

describe('amounts', () => {
  const milk = index.byCode.get('7290000042015')!
  const oil = index.byCode.get('7290000207438')!
  const cuc = index.byCode.get('a:46')!
  it('buys whole packages to cover an amount', () => {
    expect(lineCost({ quantity: 3, unit: 'l' }, milk, 6).cost).toBe(18)
    expect(lineCost({ quantity: 1, unit: 'l' }, oil, 30).cost).toBe(60)
    expect(lineCost({ quantity: 2, unit: 'unit' }, oil, 30).cost).toBe(60)
  })
  it('buys eggs by the carton', () => {
    const eggs = { ...milk, name: 'ביצים גדול L 12' }
    expect(lineCost({ quantity: 6, unit: 'unit' }, eggs, 14).cost).toBe(14)
    expect(lineCost({ quantity: 18, unit: 'unit' }, eggs, 14).cost).toBe(28)
    expect(lineCost({ quantity: 2, unit: 'pack' }, eggs, 14).cost).toBe(28)
  })
  it('prices loose produce per kg, estimating pieces', () => {
    expect(lineCost({ quantity: 500, unit: 'g' }, cuc, 8).cost).toBe(4)
    expect(lineCost({ quantity: 5, unit: 'unit' }, cuc, 8)).toEqual({ cost: 8, approx: true })
  })
})

describe('comparing chains', () => {
  it('ranks by total, counting missing items at the other chains\' average', () => {
    const quotes = [
      quoteItem(index, newItem({ name: 'חלב', quantity: 1, unit: 'unit', category: 'dairy' })),
      quoteItem(index, newItem({ name: 'מלפפון', quantity: 1, unit: 'kg', category: 'produce' })),
    ]
    const totals = compareList(index, quotes)
    expect(totals.map(t => t.chain.id)).toEqual(['b', 'c', 'a']) // 11.2, 12.4 (6.5 + est. 5.9), 13.3
    const c = totals.find(t => t.chain.id === 'c')!
    expect(c).toMatchObject({ priced: 1, estimated: 1, total: 6.5 + (6.9 + 4.9) / 2 })
  })
})
