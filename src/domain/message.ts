import { containedEntry, findInCatalog, normalize } from './catalog'
import { type ParsedEntry, QuickAdd } from './quickAdd'

/** One thing a message seems to ask for. */
export interface MessageEntry extends ParsedEntry {
  /** From parentheses: "milk (the blue carton)". */
  note: string
  /** False for text that looks like conversation rather than a product; offered, but not added by default. */
  likely: boolean
}

const words = (s: string) => new Set(s.trim().split(/\s+/))

/** Chatter around the products, dropped from the start and end of each phrase. */
const LEAD = words(`
  היי הי הייי שלום אהובי אהובתי מאמי מותק בבקשה תקנה תקני תקנו תביא תביאי תביאו קנה קני צריך צריכה צריכים אנחנו אפשר
  אתה את יכול יכולה לקנות להביא לי לנו גם וגם עוד ועוד יש אין נגמר נגמרה נגמרו חסר חסרה חסרים תודה אה אז מהסופר בסופר לסופר
  hi hey hello please pls buy get bring grab we i need also some thanks thank us me the a an and plus ok okay
  only just love mom mum dad mommy daddy dear darling sweetie guys lovely בדרך רק אמא אבא
`)
const TAIL = words('בבקשה תודה רבה מהסופר בסופר אם אפשר please pls thanks thank you too also גם מחר היום הערב tomorrow today tonight later asap love mom mum dad')
const PHRASES = /^(?:(?:can|could|would) you|we(?:'re| are) out of|pick(?: me| us)? up|don'?t forget(?: to)?|(?:remember|לזכור|לא לשכוח)(?: to)?|אל תשכחי?|רשימת קניות|shopping list)(?=\s|$)/i
/** Along the way is when, not what. */
const WHEN = /\s*\b(?:on|along) (?:the|your|my) way(?: home| back)?\b/gi
/** "Don't buy milk": understood, but offered unticked. "Don't forget milk" is the opposite. */
const NEGATED = /^(?:(?:please|we|you|i|so|and|but) )*(?:(?:do not|don'?t) (?!forget)|no need |אל (?!תשכח)|לא (?!לשכוח))(?:need |want )?(?:to |for )?/i
const QUESTION = /^(?:מה|מתי|איפה|איך|למה|מי|what|when|where|how|why|who|are|is|did|do)\s/i

/** Marks where a parenthesized note was, so it stays with its product when "and" splits the phrase. */
const NOTE_MARK = /\ue000(\d+)\ue001/g

function stripChatter(text: string): string {
  let ws = text.trim()
  for (let before = ''; before !== ws;) {
    before = ws
    ws = ws.replace(PHRASES, '').trim()
    const first = ws.split(' ')[0].toLowerCase()
    if (LEAD.has(first)) ws = ws.slice(first.length).trim()
    const last = ws.split(' ').at(-1)!.toLowerCase()
    if (TAIL.has(last)) ws = ws.slice(0, ws.length - last.length).trim()
  }
  return ws
}

/**
 * Understands a shopping request as people actually text it, e.g. several copied WhatsApp messages:
 * "[17/12, 22:10] Dana: היי תקנה בבקשה חלב ולחם, שני קילו עגבניות וקוטג׳ (5%) 🙏".
 * [known] are names the user bought before; with the catalog they decide where "and" separates products.
 */
export function parseMessage(text: string, known: string[] = []): MessageEntry[] {
  const history = new Set(known.map(normalize))
  const isProduct = (name: string) => {
    const n = normalize(name)
    return !!n && (history.has(n) || !!findInCatalog(n) || !!containedEntry(n))
  }
  const isWhole = (name: string) => history.has(normalize(name)) || !!findInCatalog(name)
  const parse = (s: string): ParsedEntry => {
    const e = QuickAdd.parseOne(stripChatter(s.replace(NOTE_MARK, '')))
    let name = e.name
    // "נגמר החלב" and a follow-up message "וחלב" both ask for "חלב".
    if (/^[הו][א-ת]/.test(name) && !isWhole(name) && isWhole(name.slice(1))) name = name.slice(1)
    return { ...e, name: name.charAt(0).toUpperCase() + name.slice(1) }
  }

  /** "milk and bread", "חלב ולחם": split only where a product follows, so "mac and cheese" stays whole. */
  const splitAnd = (s: string): string[] => {
    if (isWhole(parse(s).name)) return [s]
    const ws = s.split(' ')
    for (let i = 1; i < ws.length; i++) {
      const english = /^(?:and|&|\+)$/i.test(ws[i]) && i + 1 < ws.length
      const hebrew = /^ו[-־]?[א-ת\d]/.test(ws[i])
      if (!english && !hebrew) continue
      const left = ws.slice(0, i).join(' ')
      const right = english ? ws.slice(i + 1).join(' ') : [ws[i].replace(/^ו[-־]?/, ''), ...ws.slice(i + 1)].join(' ')
      if (/^חצי$/.test(right.split(' ')[0])) continue // "קילו וחצי" is an amount
      if (isProduct(parse(right).name) && (hebrew || isProduct(parse(left).name))) return [left, ...splitAnd(right)]
    }
    // "חלב לחם ביצים": no separators at all, but every word is a product.
    if (ws.length >= 3 && ws.every(w => findInCatalog(w.replace(NOTE_MARK, '')))) return ws
    return [s]
  }

  const out: MessageEntry[] = []
  const lines = text
    .replace(/[’‘]/g, "'")
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .split('\n')
    .map(l => l.trim()
      // Who and when, added by WhatsApp when copying several messages or exporting a chat.
      .replace(/^\[\d{1,2}[^\]]{3,25}\]\s*[^:]{1,40}:\s*/, '')
      .replace(/^\d{1,2}[./]\d{1,2}(?:[./]\d{2,4})?,?\s+\d{1,2}:\d{2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?\s*[-–]\s*[^:]{1,40}:\s*/i, '')
      .replace(/<[^>]*>|https?:\/\/\S+/g, ' ')
      .replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\u200d\ufe0f\u20e3]/gu, ' ')
      .replace(/^\s*(?:\d+[.)]\s+|[-–•*✓]+\s*)?(?:\[[ xX]?\]\s*)?/, '')
      // "To buy: milk" is a heading; "milk: 2" is an amount.
      .replace(/^([^:]{1,40}):(?:\s+|$)/, (_, head: string) => (isProduct(parse(head).name) ? `${head} ` : '')))

  for (const line of lines) {
    // A comma inside a number ("1,5 קילו") doesn't separate items; one inside parentheses belongs to the note.
    const parts = line.split(/(?:[;،]|,(?!\d)|(?<!\d),|[.!]+(?:\s+|$)|(?<=\?)\s*)(?![^(]*\))/)
    for (const part of parts) {
      const notes: string[] = []
      const plain = part.replace(/\s*\(([^)]*)\)/g, (_, n: string) => `\ue000${notes.push(n.trim()) - 1}\ue001 `)
      const asked = plain.includes('?')
      const said = plain.replace(/[?!…]+/g, ' ').replace(WHEN, ' ').replace(/\s+/g, ' ').trim()
      const negated = NEGATED.test(said)
      const clean = stripChatter(said.replace(NEGATED, ''))
      if (!clean) continue
      splitAnd(clean).forEach(piece => {
        const e = parse(piece)
        if (!/[\p{L}]/u.test(e.name)) return
        const chat = !isProduct(e.name) && (asked || QUESTION.test(e.name + ' ') || e.name.split(' ').length > 4)
        out.push({ ...e, note: [...piece.matchAll(NOTE_MARK)].map(x => notes[Number(x[1])]).filter(Boolean).join(', '), likely: !chat && !negated && !e.badAmount })
      })
    }
  }
  return out
}
