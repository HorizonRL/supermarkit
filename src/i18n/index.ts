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
  price: (v: number) => string
  date: (ts: number) => string
  dateTime: (ts: number) => string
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
    price: v => priceFmt.format(v),
    date: ts => new Date(ts).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }),
    dateTime: ts => new Date(ts).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }),
    monthName: ym => toDate(ym).toLocaleDateString(locale, { month: 'long', year: 'numeric' }),
    monthShort: ym => toDate(ym).toLocaleDateString(locale, { month: 'short' }),
  }
}

export function useI18n(): I18n {
  const { language } = useSettings()
  return useMemo(() => makeI18n(language), [language])
}
