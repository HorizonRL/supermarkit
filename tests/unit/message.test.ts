import { describe, expect, it } from 'vitest'
import { parseMessage } from '../../src/domain/message'
import { mergeItems } from '../../src/domain/suggestions'
import { item } from './fixtures'

const show = (text: string, known: string[] = []) =>
  parseMessage(text, known).filter(e => e.likely).map(e => [e.name, e.quantity, e.unit].filter(x => x != null).join(' '))

describe('shopping requests as people text them', () => {
  const cases: [string, string[]][] = [
    ['היי תקנה בבקשה חלב ולחם', ['חלב', 'לחם']],
    ['אפשר לקנות שני קילו עגבניות, חצי קילו גבינה צהובה וביצים? תודה ❤️', ['עגבניות 2 kg', 'גבינה צהובה 0.5 kg', 'ביצים']],
    ['נגמר החלב\nנייר טואלט\n3 קוטג׳', ['חלב', 'נייר טואלט', 'קוטג׳ 3 unit']],
    ['חלב\nוקוטג׳', ['חלב', 'קוטג׳']],
    ['חלב לחם ביצים', ['חלב', 'לחם', 'ביצים']],
    ['קילו עגבניות ו-2 לחם', ['עגבניות 1 kg', 'לחם 2 unit']],
    ['קילו וחצי תפוחים', ['תפוחים 1.5 kg']],
    ['1,5 קילו בננות,חלב', ['בננות 1.5 kg', 'חלב']],
    ['חבילת פסטה', ['פסטה 1 pack']],
    ['עגבניות חצי קילו', ['עגבניות 0.5 kg']],
    ['גבינה לבנה 5%', ['גבינה לבנה 5%']],
    ['Hey can you please buy milk, two breads and eggs?', ['Milk', 'Breads 2', 'Eggs']],
    ['We need a pack of pasta and some milk please!', ['Pasta 1 pack', 'Milk']],
    ['mac and cheese', ['Mac and cheese']],
    ['Shopping list:\n1. milk\n2. eggs\n- [ ] bread', ['Milk', 'Eggs', 'Bread']],
    ['To buy: milk. bread. eggs', ['Milk', 'Bread', 'Eggs']],
    ['חלב: 2', ['חלב 2']],
    ['Hi love, can you pick up milk, two kilos of tomatoes and bread?', ['Milk', 'Tomatoes 2 kg', 'Bread']],
    ['Love, milk please', ['Milk']],
    ['Eggs on the way home', ['Eggs']],
    ['Couple of lemons, bottles of wine', ['Lemons 2', 'Wine']],
    ['Tomatoes tomorrow\nOnly bread', ['Tomatoes', 'Bread']],
    ["Don't forget milk", ['Milk']],
    ['בדרך 2 קוטג׳ ושוקו לילדים', ['קוטג׳ 2', 'שוקו לילדים']],
  ]
  it.each(cases)('%s', (text, expected) => {
    expect(show(text).map(s => s.replace(/ unit$/, ''))).toEqual(expected.map(s => s.replace(/ unit$/, '')))
  })

  it('drops names and times WhatsApp adds to copied messages', () => {
    expect(show('[17/12, 22:10] Dana Levi: חלב\n[17/12/2026, 10:11:05 PM] +972 50-123-4567: לחם')).toEqual(['חלב', 'לחם'])
    expect(show('17/12/2026, 22:10 - Dana: milk\n17.12.2026, 22:11 - Dana: <Media omitted>')).toEqual(['Milk'])
  })
  it('keeps parentheses as a note, commas and all', () => {
    expect(parseMessage('חלב (תנובה, 3%), לחם')).toMatchObject([{ name: 'חלב', note: 'תנובה, 3%' }, { name: 'לחם', note: '' }])
  })
  it('keeps each note with its own product', () => {
    const notes = (s: string) => parseMessage(s).map(e => [e.name, e.note])
    expect(notes('היי חלב (3%) ולחם')).toEqual([['חלב', '3%'], ['לחם', '']])
    expect(notes('milk (3%) and bread (dark) please')).toEqual([['Milk', '3%'], ['Bread', 'dark']])
  })
  it('leaves conversation out by default, but still offers it', () => {
    const r = parseMessage('מתי אתה חוזר הביתה?\nחלב')
    expect(r.map(e => e.likely)).toEqual([false, true])
  })
  it.each(['Dont buy milk', 'don’t buy milk', 'no need for milk', 'אל תקנה חלב', 'לא צריך חלב'])('offers "%s" unticked', text => {
    expect(parseMessage(text).map(e => e.likely)).toEqual([false])
  })
  it('uses what was bought before to tell products apart', () => {
    expect(show('kombucha and milk')).toEqual(['Kombucha and milk'])
    expect(show('kombucha and milk', ['Kombucha'])).toEqual(['Kombucha', 'Milk'])
  })
  it('keeps the note when the item is already on the list', () => {
    expect(mergeItems(item({ name: 'Milk' }), item({ name: 'Milk', note: '3%' }))).toMatchObject({ quantity: 2, note: '3%' })
    expect(mergeItems(item({ name: 'Milk', note: 'blue' }), item({ name: 'Milk', note: '3%' })).note).toBe('blue')
  })
  it('finds nothing in small talk', () => expect(parseMessage('היי, תודה! ❤️')).toEqual([]))
})
