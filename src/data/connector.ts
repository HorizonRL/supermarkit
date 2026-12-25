import { auth } from './firebase'

/** The connector that lets AI assistants use the lists (see connector/). Hidden in the app until its address is set. */
export const connectorUrl = (import.meta.env.VITE_CONNECTOR_URL ?? '').replace(/\/$/, '')
/** What to give an assistant as the server's address. */
export const mcpUrl = `${connectorUrl}/mcp`

/** Opens Claude's "Add custom connector" form with SuperMarkIt filled in. Claude Duet uses the same connectors. */
export const addToClaudeUrl = `https://claude.ai/customize/connectors?${new URLSearchParams({
  modal: 'add-custom-connector', connectorName: 'SuperMarkIt', connectorUrl: mcpUrl,
})}`

async function post<T>(path: string, body: object): Promise<T & { error?: string }> {
  const r = await fetch(connectorUrl + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return r.json()
}
const refreshToken = () => auth.currentUser?.refreshToken

/** Asks the connector which app is behind a pending request, or gives it the user's answer. */
export const decide = (request: string, decision?: 'allow' | 'deny') =>
  post<{ app?: string; redirect?: string }>('/decide', { request, decision, ...(decision === 'allow' ? { refreshToken: refreshToken() } : {}) })

/** Makes a personal key for an assistant other than Claude. It is shown once and kept nowhere. */
export async function createKey(): Promise<string> {
  const r = await post<{ key?: string }>('/key', { refreshToken: refreshToken() })
  if (!r.key) throw new Error(r.error ?? 'no key')
  return r.key
}
