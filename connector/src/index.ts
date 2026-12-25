import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import type { Env } from './env'
import { authorize, createKey, decide, json, metadata, register, sessionFor, token } from './oauth'
import { buildServer } from './tools'

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    try {
      return await route(req, env)
    } catch (e) {
      console.error(e instanceof Error ? e.message : 'unknown error')
      return json({ error: 'server_error' }, 500)
    }
  },
}

async function route(req: Request, env: Env): Promise<Response> {
  const { pathname, origin } = new URL(req.url)
  const is = (method: string, path: string) => req.method === method && pathname === path

  if (is('GET', '/.well-known/oauth-protected-resource') || is('GET', '/.well-known/oauth-protected-resource/mcp')) return json(metadata.resource(origin))
  if (is('GET', '/.well-known/oauth-authorization-server')) return json(metadata.server(origin))
  if (is('POST', '/register')) return register(req, env)
  if (is('GET', '/authorize')) return authorize(req, env)
  if (is('POST', '/token')) return token(req, env)
  // Called by the SuperMarkIt site itself.
  if (is('OPTIONS', '/decide') || is('OPTIONS', '/key'))
    return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': env.SITE_URL, 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'POST' } })
  if (is('POST', '/decide')) return decide(req, env)
  if (is('POST', '/key')) return createKey(req, env)

  if (pathname === '/mcp') {
    const session = await sessionFor(req, env)
    if (!session)
      return json({ error: 'invalid_token' }, 401, { 'WWW-Authenticate': `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp", scope="lists"` })
    // Every request stands alone, so there is no event stream to open or session to end.
    if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, { Allow: 'POST' })
    const server = buildServer(env, session)
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
    await server.connect(transport)
    return transport.handleRequest(req)
  }
  if (is('GET', '/')) return Response.redirect(env.SITE_URL, 302)
  return json({ error: 'not_found' }, 404)
}
