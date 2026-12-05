import { useEffect, useState } from 'react'
import { loadIndex, type PriceIndex, type PriceIndexFile } from '../domain/prices'

/**
 * The daily price index (scripts/prices/build_index.py), published next to the GitHub Pages copy of
 * the app. In development a local copy in public/prices-dev/ is used when present.
 */
export const PRICES_URL =
  import.meta.env.VITE_PRICES_URL ||
  (import.meta.env.DEV ? `${import.meta.env.BASE_URL}prices-dev/index.json` : 'https://horizonrl.github.io/supermarkit/prices/index.json')

let pending: Promise<PriceIndex> | null = null

export function fetchPriceIndex(): Promise<PriceIndex> {
  pending ??= fetch(PRICES_URL, { cache: 'default' })
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      return r.json() as Promise<PriceIndexFile>
    })
    .then(loadIndex)
    .catch(e => {
      pending = null
      throw e
    })
  return pending
}

export function usePriceIndex(): { index?: PriceIndex; error?: unknown } {
  const [state, setState] = useState<{ index?: PriceIndex; error?: unknown }>({})
  useEffect(() => {
    let live = true
    fetchPriceIndex().then(index => live && setState({ index }), error => live && setState({ error }))
    return () => { live = false }
  }, [])
  return state
}
