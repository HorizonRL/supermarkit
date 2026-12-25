import type { Env, Session } from './env'
import { b64url, seal, sha256, unseal } from './seal'
import { SignedOut, changeGrant, createGrant, freshIdToken, readGrant } from './firebase'

/**
 * Two ways in, both approved by the signed-in person inside SuperMarkIt:
 * - Claude: OAuth 2.1 with PKCE. Claude sends the person to the app's own /connect page.
 * - Any other assistant (such as Muse): a personal key made in the app's settings.
 */
const SCOPE = 'lists'
const KEY_PREFIX = 'smk_'
export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } })
const fail = (error: string, description: string, status = 400) => json({ error, error_description: description }, status)

/** Codes are only ever sent to Claude itself, or to an app on the person's own computer (Claude Code). */
function appFor(redirect: string): string | null {
  if (redirect === 'https://claude.ai/api/mcp/auth_callback' || redirect === 'https://claude.com/api/mcp/auth_callback') return 'Claude'
  try {
    const u = new URL(redirect)
    if (u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname) && !u.username && !u.password) return 'Claude Code on this computer'
  } catch { /* not a URL */ }
  return null
}

export const metadata = {
  resource: (origin: string) => ({ resource: `${origin}/mcp`, authorization_servers: [origin], scopes_supported: [SCOPE], bearer_methods_supported: ['header'], resource_name: 'SuperMarkIt' }),
  server: (origin: string) => ({
    issuer: origin,
    authorization_endpoint: `${origin}/authorize`, token_endpoint: `${origin}/token`, registration_endpoint: `${origin}/register`,
    response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'], scopes_supported: [SCOPE],
  }),
}

export async function register(req: Request, env: Env) {
  const b: any = await req.json().catch(() => null)
  const redirects = b?.redirect_uris
  if (!Array.isArray(redirects) || !redirects.length || redirects.length > 10 || !redirects.every((r) => typeof r === 'string' && appFor(r)))
    return fail('invalid_redirect_uri', 'Only Claude can connect this way. For other assistants, make a key in the SuperMarkIt app')
  const now = Math.floor(Date.now() / 1000)
  return json({
    client_id: await seal(env.TOKEN_SECRET, 'client', { redirects }), client_id_issued_at: now,
    redirect_uris: redirects, client_name: String(b.client_name || 'Claude').slice(0, 80),
    token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], scope: SCOPE,
  }, 201)
}

/** Exact match, except that an app on this computer may pick its port when it starts. */
function registered(redirects: string[], redirect: string) {
  const portless = (u: string) => { const x = new URL(u); x.port = ''; return x.href }
  return redirects.some((r) => r === redirect || (r.startsWith('http:') && redirect.startsWith('http:') && portless(r) === portless(redirect)))
}

interface AuthRequest { client: string; redirect: string; challenge: string; state?: string; app: string }

export async function authorize(req: Request, env: Env) {
  const origin = new URL(req.url).origin
  const q = new URL(req.url).searchParams
  const redirect = q.get('redirect_uri') || '', client = q.get('client_id') || ''
  const app = appFor(redirect)
  const known = await unseal<{ redirects: string[] }>(env.TOKEN_SECRET, 'client', client)
  // Never redirect to an address we don't trust: say so here instead.
  if (!app || !known || !registered(known.redirects, redirect)) return new Response('This connection request is not valid. Start again from Claude.', { status: 400 })
  const state = q.get('state') || undefined
  const back = (error: string) => {
    const u = new URL(redirect); u.searchParams.set('error', error); if (state) u.searchParams.set('state', state)
    return Response.redirect(u.href, 302)
  }
  if (q.get('response_type') !== 'code') return back('unsupported_response_type')
  const challenge = q.get('code_challenge') || ''
  if (q.get('code_challenge_method') !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) return back('invalid_request')
  const resource = q.get('resource')
  if (resource && resource.replace(/\/$/, '') !== `${origin}/mcp` && resource.replace(/\/$/, '') !== origin) return back('invalid_target')
  const request = await seal(env.TOKEN_SECRET, 'request', { client, redirect, challenge, state, app } satisfies AuthRequest, 15 * 60)
  return Response.redirect(`${env.SITE_URL}/#/connect/${request}`, 302)
}

/** Called by the app's /connect page: first to show what is asking, then with the person's decision. */
export async function decide(req: Request, env: Env) {
  if (req.headers.get('Origin') !== env.SITE_URL) return fail('forbidden', 'Wrong site', 403)
  const cors = { 'Access-Control-Allow-Origin': env.SITE_URL, Vary: 'Origin' }
  const b: any = await req.json().catch(() => ({}))
  const r = await unseal<AuthRequest>(env.TOKEN_SECRET, 'request', String(b.request || ''))
  if (!r) return json({ error: 'expired' }, 400, cors)
  if (b.decision !== 'allow' && b.decision !== 'deny') return json({ app: r.app }, 200, cors)

  const u = new URL(r.redirect)
  if (r.state) u.searchParams.set('state', r.state)
  if (b.decision === 'deny') { u.searchParams.set('error', 'access_denied'); return json({ redirect: u.href }, 200, cors) }
  try {
    const me = await freshIdToken(env, String(b.refreshToken || ''))
    const grant = b64url(crypto.getRandomValues(new Uint8Array(12)))
    await createGrant(env, me, me.uid, grant, { app: r.app, status: 'pending', turn: 0, createdAt: Date.now() })
    u.searchParams.set('code', await seal(env.TOKEN_SECRET, 'code', { fb: me.refreshToken, uid: me.uid, grant, client: r.client, redirect: r.redirect, challenge: r.challenge }, 5 * 60))
    return json({ redirect: u.href }, 200, cors)
  } catch (e) {
    if (e instanceof SignedOut) return json({ error: 'signed_out' }, 401, cors)
    throw e
  }
}

/** Called by the app's settings: makes a personal key for an assistant that can't use the sign-in above. */
export async function createKey(req: Request, env: Env) {
  if (req.headers.get('Origin') !== env.SITE_URL) return fail('forbidden', 'Wrong site', 403)
  const cors = { 'Access-Control-Allow-Origin': env.SITE_URL, Vary: 'Origin' }
  const b: any = await req.json().catch(() => ({}))
  try {
    const me = await freshIdToken(env, String(b?.refreshToken || ''))
    const grant = b64url(crypto.getRandomValues(new Uint8Array(12)))
    await createGrant(env, me, me.uid, grant, { app: 'key', status: 'active', turn: 0, createdAt: Date.now() })
    return json({ key: KEY_PREFIX + (await seal(env.TOKEN_SECRET, 'key', { fb: me.refreshToken, uid: me.uid, grant })) }, 200, cors)
  } catch (e) {
    if (e instanceof SignedOut) return json({ error: 'signed_out' }, 401, cors)
    throw e
  }
}

type Fresh = Awaited<ReturnType<typeof freshIdToken>>
async function issue(env: Env, me: Fresh, grant: string, client: string, turn: number) {
  const session: Session = { idToken: me.idToken, uid: me.uid, grantId: grant, email: me.email, name: me.name }
  const ttl = Math.max(60, me.exp - Math.floor(Date.now() / 1000) - 60)
  return json({
    access_token: await seal(env.TOKEN_SECRET, 'access', session, ttl), token_type: 'Bearer', expires_in: ttl, scope: SCOPE,
    refresh_token: await seal(env.TOKEN_SECRET, 'refresh', { fb: me.refreshToken, uid: me.uid, grant, client, turn }),
  })
}

export async function token(req: Request, env: Env) {
  const f = new URLSearchParams(await req.text())
  const client = f.get('client_id') || ''
  try {
    if (f.get('grant_type') === 'authorization_code') {
      const c = await unseal<{ fb: string; uid: string; grant: string; client: string; redirect: string; challenge: string }>(env.TOKEN_SECRET, 'code', f.get('code') || '')
      if (!c || c.client !== client || c.redirect !== f.get('redirect_uri')) return fail('invalid_grant', 'Code is not valid')
      if (b64url(await sha256(f.get('code_verifier') || '')) !== c.challenge) return fail('invalid_grant', 'Wrong code verifier')
      const me = await freshIdToken(env, c.fb)
      const g = await readGrant(env, me, c.uid, c.grant)
      // A code works once: the first use turns the connection from pending to active.
      if (!g || g.grant.status !== 'pending' || !(await changeGrant(env, me, c.uid, c.grant, g.updateTime, { status: 'active', turn: 1 })))
        return fail('invalid_grant', 'Code was already used')
      return issue(env, me, c.grant, client, 1)
    }
    if (f.get('grant_type') === 'refresh_token') {
      const t = await unseal<{ fb: string; uid: string; grant: string; client: string; turn: number }>(env.TOKEN_SECRET, 'refresh', f.get('refresh_token') || '')
      if (!t || t.client !== client) return fail('invalid_grant', 'Refresh token is not valid')
      const me = await freshIdToken(env, t.fb)
      const g = await readGrant(env, me, t.uid, t.grant)
      if (!g || g.grant.status !== 'active') return fail('invalid_grant', 'Disconnected')
      // Each refresh token is replaced when used. The one just before still works, in case Claude never got our answer.
      if (t.turn === g.grant.turn - 1) return issue(env, me, t.grant, client, g.grant.turn)
      if (t.turn !== g.grant.turn) return fail('invalid_grant', 'Refresh token was already used')
      await changeGrant(env, me, t.uid, t.grant, g.updateTime, { turn: t.turn + 1 })
      return issue(env, me, t.grant, client, t.turn + 1)
    }
    return fail('unsupported_grant_type', 'Use authorization_code or refresh_token')
  } catch (e) {
    if (e instanceof SignedOut) return fail('invalid_grant', 'Sign in to SuperMarkIt again')
    throw e
  }
}

/** The signed-in person behind a request, or null if they must connect (again). */
export async function sessionFor(req: Request, env: Env): Promise<Session | null> {
  const t = /^Bearer (.+)$/i.exec(req.headers.get('Authorization') || '')?.[1]
  const s = !t ? null : t.startsWith(KEY_PREFIX) ? await keySession(env, t.slice(KEY_PREFIX.length)) : await unseal<Session>(env.TOKEN_SECRET, 'access', t)
  if (!s) return null
  // Checked every time, so "Disconnect" in the app takes effect right away.
  const g = await readGrant(env, s, s.uid, s.grantId)
  return g?.grant.status === 'active' ? s : null
}

/** Sign-ins made from keys, reused while they last. Whether the key still works is checked separately, every time. */
const signedIn = new Map<string, { session: Session; exp: number }>()

async function keySession(env: Env, key: string): Promise<Session | null> {
  const k = await unseal<{ fb: string; uid: string; grant: string }>(env.TOKEN_SECRET, 'key', key)
  if (!k) return null
  const hit = signedIn.get(k.grant)
  if (hit && hit.exp > Date.now() / 1000 + 60) return hit.session
  try {
    const me = await freshIdToken(env, k.fb)
    const session = { idToken: me.idToken, uid: me.uid, grantId: k.grant, email: me.email, name: me.name }
    if (signedIn.size >= 500) signedIn.clear()
    signedIn.set(k.grant, { session, exp: me.exp })
    return session
  } catch (e) {
    if (e instanceof SignedOut) return null
    throw e
  }
}
