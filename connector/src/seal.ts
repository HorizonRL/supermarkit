/**
 * Encrypted, tamper-proof tokens (AES-GCM). Everything the sign-in flow has to remember
 * travels inside them, so the server keeps no database of its own.
 */
const enc = new TextEncoder(), dec = new TextDecoder()
let cached: { secret: string; key: Promise<CryptoKey> } | undefined

export const b64url = (b: Uint8Array) => {
  let s = ''
  for (const x of b) s += String.fromCharCode(x)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export const unb64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
export const sha256 = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))

function keyFor(secret: string) {
  if (!secret || secret.length < 32) throw new Error('TOKEN_SECRET is missing or too short')
  if (cached?.secret !== secret)
    cached = { secret, key: sha256(secret).then((raw) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])) }
  return cached.key
}

/** `type` is bound to the token, so e.g. a refresh token can't be used as an access token. */
export async function seal(secret: string, type: string, data: object, ttlSeconds?: number) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const body = { ...data, ...(ttlSeconds ? { exp: Math.floor(Date.now() / 1000) + ttlSeconds } : {}) }
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(type) }, await keyFor(secret), enc.encode(JSON.stringify(body)))
  const out = new Uint8Array(12 + ct.byteLength)
  out.set(iv); out.set(new Uint8Array(ct), 12)
  return b64url(out)
}

/** Returns null for anything forged, of another type, or expired. */
export async function unseal<T>(secret: string, type: string, token: string): Promise<T | null> {
  const key = await keyFor(secret)
  try {
    const raw = unb64url(token)
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12), additionalData: enc.encode(type) }, key, raw.slice(12))
    const data = JSON.parse(dec.decode(pt))
    return data.exp && data.exp < Date.now() / 1000 ? null : data
  } catch { return null }
}
