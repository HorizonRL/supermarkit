/**
 * Text shared to the installed app from another app's Share menu (Android; see `share_target` in
 * vite.config.ts). It arrives as `?text=...`: it's taken out of the address bar right away and kept
 * until the quick-list screen picks it up, so it survives signing in first.
 */
let pending = ''

export function captureSharedText() {
  const q = new URLSearchParams(location.search)
  if (!q.has('text')) return
  pending = q.get('text') ?? ''
  history.replaceState(null, '', `${location.pathname}#/add`)
}

export const sharedText = () => pending
export const clearSharedText = () => { pending = '' }
