import { useSyncExternalStore } from 'react'
import type { AppSettings, Language } from '../model'

const KEY = 'supermarkit.settings'
const browserLang: Language = typeof navigator !== 'undefined' && /^(he|iw)\b/i.test(navigator.language) ? 'he' : 'en'
const DEFAULTS: AppSettings = { theme: 'system', language: browserLang, showStopwatch: true, showPace: true, lastStoreId: null, lastListId: null, finishMode: 'noNeed', swipeTipSeen: false, tripSwipeTipSeen: false, shareReceipts: false, dinersOffer: 'none' }

function load(): AppSettings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {
    return DEFAULTS
  }
}

let current = load()
const listeners = new Set<() => void>()

export function updateSettings(patch: Partial<AppSettings>) {
  current = { ...current, ...patch }
  localStorage.setItem(KEY, JSON.stringify(current))
  listeners.forEach(l => l())
}

/** Device-local preferences (theme, language, trip view options). */
export function useSettings(): AppSettings {
  return useSyncExternalStore(
    l => { listeners.add(l); return () => listeners.delete(l) },
    () => current,
  )
}
