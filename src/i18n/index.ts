import { useMemo } from 'react'
import { useSettings } from '../data/settings'
import { formatQuantity } from '../domain/session'
import type { Category, Language, QtyUnit } from '../model'
import { en, he, type Plural, type StringKey } from './strings'

const fill = (s: string, args: (string | number)[]) => s.replace(/\{(\d+)\}/g, (_, i) => String(args[Number(i)] ?? ''))

export interface I18n {
  lang: Language
  dir: 'ltr' | 'rtl'
  locale: string
  t: (key: StringKey, ...args: (string | number)[]) => string
  plural: (key: StringKey, n: number) => string
  list: (key: StringKey) => string[]
  category: (c: Category) => string
  unit: (u: QtyUnit) => string
  amount: (q: number, u: QtyUnit) => string
  /** Short form for rows: "×6" for plain units, "1.5 kg" for the rest. */
  short: (q: number, u: QtyUnit) => string
  price: (v: number) => string
  date: (ts: number) => string
  dateTime: (ts: number) => string
  /** A day within a known year: "Wed, Dec 23". */
  day: (ts: number) => string
  /** A rounded length of time: "40 min", "1:05 h". */
  duration: (ms: number) => string
  /** A signed change: "+12%". Kept together in right-to-left text. */
  percent: (v: number) => string
  monthName: (ym: string) => string
  monthShort: (ym: string) => string
}

export function makeI18n(lang: Language): I18n {
  const dict = lang === 'he' ? he : en
  const locale = lang === 'he' ? 'he-IL' : 'en-US'
  const raw = (key: StringKey) => dict[key] ?? en[key]
  const t = (key: StringKey, ...args: (string | number)[]) => {
    const v = raw(key)
    return typeof v === 'string' ? fill(v, args) : String(key)
  }
  const plural = (key: StringKey, n: number) => {
    const v = raw(key) as Plural
    const form = n === 1 ? v.one : n === 2 && v.two ? v.two : v.other
    return fill(form, [n])
  }
  const unit = (u: QtyUnit) => t(`unit_${u}` as StringKey)
  const priceFmt = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const toDate = (ym: string) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1)
  return {
    lang,
    dir: lang === 'he' ? 'rtl' : 'ltr',
    locale,
    t,
    plural,
    list: key => raw(key) as string[],
    category: c => t(`cat_${c}` as StringKey),
    unit,
    amount: (q, u) => `${formatQuantity(q)} ${q === 1 && (u === 'unit' || u === 'pack') ? t(`unit_${u}_one` as StringKey) : unit(u)}`,
    short: (q, u) => (u === 'unit' ? `×${formatQuantity(q)}` : `${formatQuantity(q)} ${q === 1 && u === 'pack' ? t('unit_pack_one') : unit(u)}`),
    price: v => `₪${priceFmt.format(v)}`,
    date: ts => new Date(ts).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }),
    dateTime: ts => new Date(ts).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }),
    day: ts => new Date(ts).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' }),
    duration: ms => {
      const min = Math.max(1, Math.round(ms / 60_000))
      return min < 60 ? t('minutes', min) : t('hours', `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`)
    },
    percent: v => `\u2066${v > 0 ? '+' : ''}${v.toFixed(0)}%\u2069`,
    monthName: ym => toDate(ym).toLocaleDateString(locale, { month: 'long', year: 'numeric' }),
    monthShort: ym => toDate(ym).toLocaleDateString(locale, { month: 'short' }),
  }
}

export function useI18n(): I18n {
  const { language } = useSettings()
  return useMemo(() => makeI18n(language), [language])
}
