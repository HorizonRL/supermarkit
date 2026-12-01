export interface ImageSuggestion {
  thumbUrl: string
  fullUrl: string
  source: string
}

const enc = encodeURIComponent

export const wikimediaUrl = (q: string) =>
  'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search' +
  `&gsrsearch=${enc(`${q} filetype:bitmap`)}&gsrnamespace=6&gsrlimit=10&prop=imageinfo&iiprop=url&iiurlwidth=320`

// The search-a-licious API allows browser requests (the older cgi/search.pl does not send CORS headers).
export const openFoodFactsUrl = (q: string) =>
  `https://search.openfoodfacts.org/search?q=${enc(q)}&page_size=24&fields=code,images`

interface WikiPage { index?: number; imageinfo?: { thumburl?: string; url?: string }[] }

export function parseWikimedia(json: unknown): ImageSuggestion[] {
  const pages = (json as { query?: { pages?: Record<string, WikiPage> } })?.query?.pages
  if (!pages) return []
  return Object.values(pages)
    .map(p => {
      const info = p.imageinfo?.[0]
      const thumb = info?.thumburl || info?.url || ''
      const full = info?.url ?? ''
      if (!thumb || !/\.(jpe?g|png|webp)/i.test(full)) return null
      return { index: p.index ?? 99, s: { thumbUrl: thumb, fullUrl: thumb, source: 'Wikimedia Commons' } }
    })
    .filter((x): x is { index: number; s: ImageSuggestion } => x !== null)
    .sort((a, b) => a.index - b.index)
    .map(x => x.s)
}

interface OffHit { code?: string; images?: { selected?: { front?: Record<string, { rev?: number }> } } }

/** Image folder of a product: codes are split 3/3/3/rest after padding to 13 digits. */
function offFolder(code: string): string | null {
  if (!/^\d+$/.test(code)) return null
  if (code.length <= 8) return code
  const p = code.padStart(13, '0')
  return `${p.slice(0, 3)}/${p.slice(3, 6)}/${p.slice(6, 9)}/${p.slice(9)}`
}

export function parseOpenFoodFacts(json: unknown): ImageSuggestion[] {
  const hits = (json as { hits?: OffHit[] })?.hits
  if (!Array.isArray(hits)) return []
  const out: ImageSuggestion[] = []
  for (const h of hits) {
    const folder = h.code ? offFolder(h.code) : null
    const front = h.images?.selected?.front
    if (!folder || !front) continue
    const lang = Object.keys(front).find(l => /^[a-z]{2}$/.test(l) && typeof front[l]?.rev === 'number')
    if (!lang) continue
    const base = `https://images.openfoodfacts.org/images/products/${folder}/front_${lang}.${front[lang].rev}`
    out.push({ thumbUrl: `${base}.200.jpg`, fullUrl: `${base}.400.jpg`, source: 'Open Food Facts' })
    if (out.length >= 10) break
  }
  return out
}

export function interleave<T>(a: T[], b: T[]): T[] {
  const out: T[] = []
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (i < a.length) out.push(a[i])
    if (i < b.length) out.push(b[i])
  }
  return out
}

async function getJson(url: string): Promise<unknown> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 10000)
  try {
    const r = await fetch(url, { signal: ctrl.signal })
    return r.ok ? await r.json() : null
  } finally {
    clearTimeout(timer)
  }
}

/** Free, key-less picture suggestions: Wikimedia Commons (generic photos) + Open Food Facts (products). */
export async function searchImages(query: string): Promise<ImageSuggestion[]> {
  const q = query.trim()
  if (!q) return []
  const [wiki, off] = await Promise.all([
    getJson(wikimediaUrl(q)).then(parseWikimedia).catch(() => []),
    getJson(openFoodFactsUrl(q)).then(parseOpenFoodFacts).catch(() => []),
  ])
  const seen = new Set<string>()
  return interleave(wiki, off).filter(s => !seen.has(s.thumbUrl) && !!seen.add(s.thumbUrl)).slice(0, 18)
}

/** Uploaded photos are downscaled and stored inline (data URI) so lists stay self-contained. */
export async function compressImage(file: File, maxSide = 384): Promise<string | null> {
  try {
    const bmp = await createImageBitmap(file)
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bmp.width * scale)
    canvas.height = Math.round(bmp.height * scale)
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.72)
  } catch {
    return null
  }
}

/** Only http(s) and inline JPEG/PNG/WebP pictures are shown, so a list can't smuggle in other URL schemes. */
export function safePicture(src: string | null | undefined): string | null {
  if (!src) return null
  if (/^https?:\/\//i.test(src)) return src
  if (/^data:image\/(jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(src)) return src
  return null
}
