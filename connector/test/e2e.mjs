// End-to-end test: Firebase emulator (real rules) + the connector + a real MCP client. Run with `npm test`.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'

const B = 'http://localhost:8797', SITE = 'http://site.test', P = 'demo-supermarkit'
const AUTH = 'http://127.0.0.1:9399', FS = 'http://127.0.0.1:8380'
const CB = 'https://claude.ai/api/mcp/auth_callback'
const vars = { SITE_URL: SITE, FIREBASE_PROJECT_ID: P, FIREBASE_API_KEY: 'fake', TOKEN_SECRET: randomBytes(32).toString('hex'), FIRESTORE_URL: FS, SECURETOKEN_URL: `${AUTH}/securetoken.googleapis.com` }
const w = spawn(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'dev', '--port', '8797', '--inspector-port', '9797', ...Object.entries(vars).flatMap(([k, v]) => ['--var', `${k}:${v}`])], { stdio: ['ignore', 'pipe', 'pipe'] })
let log = ''; w.stdout.on('data', (d) => (log += d)); w.stderr.on('data', (d) => (log += d))
let step = 'start'
const ok = (n) => { console.log('ok  ', n); step = n }

const user = async (email, name, verified = true) => (await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=fake`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ requestUri: 'http://localhost', returnSecureToken: true, postBody: new URLSearchParams({ providerId: 'google.com', id_token: JSON.stringify({ sub: email, email, email_verified: verified, name }) }).toString() }),
})).json()
const post = (path, body, headers = {}) => fetch(B + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })
const form = async (o) => { const r = await fetch(B + '/token', { method: 'POST', body: new URLSearchParams(o) }); return { status: r.status, ...(await r.json()) } }

// Reads and seeds documents directly; "owner" skips the rules, a user's token doesn't.
const DOCS = `${FS}/v1/projects/${P}/databases/(default)/documents`
const enc = (v) => v === null ? { nullValue: null } : typeof v === 'string' ? { stringValue: v } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { integerValue: String(v) } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : { mapValue: { fields: encF(v) } }
const encF = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]))
const dec = (v) => 'integerValue' in v ? Number(v.integerValue) : 'nullValue' in v ? null : 'doubleValue' in v ? v.doubleValue : Object.values(v)[0]
const raw = (path, init = {}, token = 'owner') => fetch(`${DOCS}/${path}`, { ...init, headers: { Authorization: `Bearer ${token}` } })
const seed = async (path, data) => { const r = await raw(path, { method: 'PATCH', body: JSON.stringify({ fields: encF(data) }) }); assert(r.ok, await r.text()) }
const get = async (path) => Object.fromEntries(Object.entries((await (await raw(path)).json()).fields).map(([k, v]) => [k, dec(v)]))
const list = (o, extra = {}) => ({ name: 'Home', emoji: '🏠', ownerId: o.localId, ownerEmail: o.email, memberEmails: [o.email], memberNames: { [o.email]: o.displayName }, itemCount: 0, activeSessionId: null, createdAt: 1, updatedAt: 1, ...extra })

async function start(redirect = CB, reg = [redirect]) {
  const c = await (await post('/register', { redirect_uris: reg, client_name: 'Claude' })).json()
  const verifier = randomBytes(32).toString('base64url')
  const q = new URLSearchParams({ response_type: 'code', client_id: c.client_id, redirect_uri: redirect, state: 's1', code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verifier).digest('base64url'), resource: B + '/mcp' })
  const r = await fetch(`${B}/authorize?${q}`, { redirect: 'manual' })
  const to = r.headers.get('location')
  if (r.status === 302) assert(to.startsWith(`${SITE}/#/connect/`), to)
  return { client: c.client_id, verifier, status: r.status, request: to?.split('#/connect/')[1] }
}
async function connect(refreshToken) {
  const a = await start()
  const d = await (await post('/decide', { request: a.request, decision: 'allow', refreshToken }, { Origin: SITE })).json()
  const u = new URL(d.redirect); assert.equal(u.searchParams.get('state'), 's1')
  const body = { grant_type: 'authorization_code', code: u.searchParams.get('code'), client_id: a.client, redirect_uri: CB, code_verifier: a.verifier }
  return { ...a, body, t: await form(body) }
}
async function mcp(token) {
  const c = new Client({ name: 't', version: '1' })
  await c.connect(new StreamableHTTPClientTransport(new URL(B + '/mcp'), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }))
  const call = async (name, args = {}) => { const r = await c.callTool({ name, arguments: args }); const s = r.content[0].text; if (r.isError) throw new Error(s); return JSON.parse(s) }
  return { c, call }
}

try {
  for (let i = 0; ; i++) { try { await fetch(B + '/.well-known/oauth-authorization-server'); break } catch { if (i > 60) throw new Error('connector did not start'); await new Promise((r) => setTimeout(r, 500)) } }
  const [dana, avi, eve, fake] = await Promise.all([user('dana@example.com', 'Dana Levi'), user('avi@example.com', 'Avi'), user('eve@example.com', 'Eve'), user('fake@example.com', 'Fake', false)])

  // ---- sign-in ----
  const un = await post('/mcp', {}); assert.equal(un.status, 401); assert.match(un.headers.get('www-authenticate'), /resource_metadata="http:\/\/localhost:8797\/\.well-known/)
  assert.equal((await (await fetch(B + '/.well-known/oauth-protected-resource/mcp')).json()).resource, B + '/mcp'); ok('unauthenticated gets 401 with discovery')
  for (const bad of ['https://evil.example/cb', 'http://localhost.evil.example/cb', 'https://claude.ai.evil.example/api/mcp/auth_callback', 'javascript:alert(1)']) assert.equal((await post('/register', { redirect_uris: [bad] })).status, 400)
  assert.equal((await start('http://localhost:9/other', ['http://localhost:9/cb'])).status, 400); ok('other redirect addresses refused')
  assert.equal((await start('http://localhost:5555/callback', ['http://localhost/callback'])).status, 302); ok('Claude Code may choose its port')
  const a = await start()
  assert.equal((await post('/decide', { request: a.request, decision: 'allow', refreshToken: dana.refreshToken }, { Origin: 'https://evil.example' })).status, 403); ok('approval only from the SuperMarkIt site')
  assert.equal((await (await post('/decide', { request: a.request }, { Origin: SITE })).json()).app, 'Claude')
  assert.match((await (await post('/decide', { request: a.request, decision: 'deny' }, { Origin: SITE })).json()).redirect, /error=access_denied/); ok('deny works')
  const s = await connect(dana.refreshToken); assert.equal(s.t.status, 200, JSON.stringify(s.t))
  assert.equal((await form(s.body)).error, 'invalid_grant'); ok('code works once')
  const s2 = await start(); const d2 = await (await post('/decide', { request: s2.request, decision: 'allow', refreshToken: dana.refreshToken }, { Origin: SITE })).json()
  assert.equal((await form({ ...s.body, client_id: s2.client, code: new URL(d2.redirect).searchParams.get('code'), code_verifier: 'x'.repeat(43) })).error, 'invalid_grant'); ok('wrong verifier refused')
  assert.equal((await post('/mcp', {}, { Authorization: `Bearer ${s.t.refresh_token}` })).status, 401); ok('refresh token is not an access token')
  const ref = (t) => form({ grant_type: 'refresh_token', refresh_token: t, client_id: s.client })
  const r1 = await ref(s.t.refresh_token); assert.equal(r1.status, 200)
  assert.equal((await ref(s.t.refresh_token)).status, 200) // lost answer: previous one still works
  const r2 = await ref(r1.refresh_token); assert.equal(r2.status, 200)
  assert.equal((await ref(s.t.refresh_token)).error, 'invalid_grant'); ok('refresh rotates, old tokens die')

  // ---- tools ----
  const { c, call } = await mcp(r2.access_token)
  const tools = (await c.listTools()).tools
  assert.deepEqual(tools.map((t) => t.name).sort(), ['add_items', 'get_list', 'list_lists', 'update_items']); assert(tools.every((t) => t.title && t.annotations)); ok('only the four safe tools')
  await assert.rejects(call('add_items', { items: [{ name: 'Milk' }] }), /no lists yet/); ok('no lists: clear message')
  await seed('lists/alone', list(dana, { name: 'Mine', updatedAt: 9 }))
  await seed('lists/home', list(dana, { memberEmails: [dana.email, avi.email], memberNames: { [dana.email]: 'Dana Levi', [avi.email]: 'Avi' }, itemCount: 2 }))
  await seed('lists/secret', list(eve, { name: 'Secret' }))
  const item = (name, x = {}) => ({ name, nameLower: name.toLowerCase(), category: 'dairy', quantity: 1, unit: 'unit', picture: null, addedBy: 'Dana', createdAt: 1, noNeed: false, barcode: null, note: '', ...x })
  await seed('lists/home/items/milk', item('חלב', { picture: 'data:image/jpeg;base64,AAAA', barcode: '729' })); await seed('lists/home/items/eggs', item('Eggs', { noNeed: true, quantity: 12 }))
  await seed(`users/${dana.localId}/frequent/oat bar`, { name: 'Oat bar', category: 'snacks', unit: 'pack', picture: 'https://x.test/oat.jpg', count: 4 })
  const ll = await call('list_lists'); assert.equal(ll.lists.length, 2); assert.equal(ll.lists.find((l) => l.usual).id, 'home'); assert.deepEqual(ll.lists.find((l) => l.usual).sharedWith, ['Avi']); ok('lists shown; the shared one is the usual one')

  const add = await call('add_items', { items: [{ name: 'חלב', quantity: 2 }, { name: 'eggs', quantity: 6 }, { name: 'Oat bar' }, { name: 'עגבניות', quantity: 1.5, unit: 'kg', note: 'Ripe' }, { name: 'עגבניות', quantity: 0.5, unit: 'kg' }, { name: 'Zorgle', type: 'pets' }] })
  assert.equal(add.list.id, 'home')
  assert.deepEqual(add.added.map((i) => [i.name, i.quantity, i.unit, i.type]), [['Oat bar', 1, 'pack', 'snacks'], ['עגבניות', 2, 'kg', 'produce'], ['Zorgle', 1, 'unit', 'pets']])
  assert.deepEqual(add.alreadyOnList.map((i) => [i.name, i.quantity, i.before]), [['חלב', 3, '1 unit'], ['Eggs', 6, 'not needed']])
  const milk = await get('lists/home/items/milk'); assert.equal(milk.quantity, 3); assert.equal(milk.picture, 'data:image/jpeg;base64,AAAA'); assert.equal(milk.barcode, '729')
  const oat = await get(`lists/home/items/${add.added[0].id}`); assert.equal(oat.picture, 'https://x.test/oat.jpg'); assert.equal(oat.addedBy, 'Dana Levi'); assert.equal(oat.nameLower, 'oat bar'); assert.equal(oat.noNeed, false); assert(oat.createdAt > 1e12)
  assert.equal((await get('lists/home')).itemCount, 5); assert.equal((await get(`users/${dana.localId}/frequent/oat bar`)).count, 5); ok('adding merges, sorts by type and keeps pictures, like the app')

  await call('update_items', { items: [{ itemId: 'milk', needed: false }, { itemId: add.added[1].id, quantity: 3, note: '' }] })
  await seed('lists/home/sessions/t1', { state: 'SHOPPING', startedByName: 'Avi', storeName: 'Shufersal', itemStates: { eggs: 'PICKED' } })
  await raw('lists/home?updateMask.fieldPaths=activeSessionId', { method: 'PATCH', body: JSON.stringify({ fields: { activeSessionId: { stringValue: 't1' } } }) })
  const g = await call('get_list'); assert.deepEqual(g.notNeeded.map((i) => i.id), ['milk']); assert.equal(g.needed.find((i) => i.id === 'eggs').status, 'picked'); assert.equal(g.shoppingNow.by, 'Avi')
  const tom = g.needed.find((i) => i.name === 'עגבניות'); assert.equal(tom.quantity, 3); assert.equal(tom.note, undefined); assert(!JSON.stringify(g).includes('base64')); ok('amount, note, not needed and trip status')

  await assert.rejects(call('update_items', { items: [{ itemId: 'nope', quantity: 1 }] }), /No item with id/)
  await assert.rejects(call('update_items', { items: [{ itemId: 'eggs', quantity: 1 }, { itemId: 'eggs', quantity: 2 }] }), /twice/)
  await assert.rejects(call('add_items', { items: [{ name: 'X', quantity: -1 }] })); ok('bad input refused with a clear reason')
  await Promise.all([1, 2, 3].map(() => call('add_items', { listId: 'alone', items: [{ name: 'Bread' }] })))
  const many = await call('add_items', { listId: 'alone', items: Array.from({ length: 50 }, (_, i) => ({ name: `Thing ${String.fromCharCode(65 + i % 26)}${i}` })) }); assert.equal(many.added.length, 50)
  await Promise.all([1, 2, 3].map(() => call('add_items', { listId: 'alone', items: [{ name: 'Thing A0' }] })))
  assert.equal((await call('get_list', { listId: 'alone' })).needed.find((i) => i.name === 'Thing A0').quantity, 4); ok('50 at once works, and simultaneous changes to one item all count')
  await seed('voiceSettings/dana@example.com', { listId: 'alone' })
  assert.equal((await call('get_list')).list.id, 'alone'); ok('the voice list from Settings is the usual list')

  // ---- personal key (Muse and others) ----
  assert.equal((await post('/key', { refreshToken: dana.refreshToken }, { Origin: 'https://evil.example' })).status, 403)
  assert.equal((await post('/key', { refreshToken: 'x' }, { Origin: SITE })).status, 401)
  assert.equal((await post('/key', { refreshToken: fake.refreshToken }, { Origin: SITE })).status, 401)
  const { key } = await (await post('/key', { refreshToken: avi.refreshToken }, { Origin: SITE })).json(); assert.match(key, /^smk_/)
  const am = await mcp(key); assert.equal((await am.call('add_items', { items: [{ name: 'Butter' }] })).list.id, 'home')
  assert.equal((await post('/mcp', {}, { Authorization: `Bearer ${key.slice(0, -3)}AAA` })).status, 401); ok('a personal key works for its owner; forged ones do not')

  // ---- access limits ----
  const e = await connect(eve.refreshToken), em = await mcp(e.t.access_token)
  assert.deepEqual((await em.call('list_lists')).lists.map((l) => l.id), ['secret'])
  for (const [n, x] of [['get_list', {}], ['add_items', { items: [{ name: 'Spam' }] }], ['update_items', { items: [{ itemId: 'milk', needed: true }] }]]) await assert.rejects(em.call(n, { listId: 'home', ...x }), /No such list/)
  await assert.rejects(em.call('get_list', { listId: '../connections/x' }), /No such list/); ok("another user can't see or change the list")
  const apps = `connections/${dana.localId}/apps`
  assert.equal((await raw(apps, {}, eve.idToken)).status, 403)
  const mine = (await (await raw(apps, {}, dana.idToken)).json()).documents.filter((d) => d.fields.status.stringValue === 'active'); assert.equal(mine.length, 1)
  await raw(mine[0].name.split('/documents/')[1], { method: 'DELETE' }, dana.idToken)
  await assert.rejects(call('list_lists')); assert.equal((await ref(r2.refresh_token)).error, 'invalid_grant')
  const his = (await (await raw(`connections/${avi.localId}/apps`, {}, avi.idToken)).json()).documents[0]
  await raw(his.name.split('/documents/')[1], { method: 'DELETE' }, avi.idToken); await assert.rejects(am.call('list_lists')); ok('Disconnect cuts access at once, for both kinds')
  console.log('ALL PASSED')
} catch (e) { console.log('FAILED after:', step, '\n', e); console.log(log.slice(-2500)); process.exitCode = 1 } finally { w.kill(); setTimeout(() => process.exit(), 500) }
