/**
 * Android's Back button. The app starts with two history entries at the home address: an "exit" entry with
 * the home screen on top of it. Back from home lands on the exit entry, where the app says that one more
 * Back leaves (see ui/components/BackGuard.tsx). Other systems have no Back button that closes the app.
 */
export const isAndroid = /Android/i.test(navigator.userAgent)

const BUILT = 'supermarkit.back'

/** Puts the exit and home entries behind the address the app was opened at. Call before the router starts. */
export function prepareBack() {
  // The router numbers its entries, so a numbered one means this was already done (e.g. before a reload).
  if (!isAndroid || history.state?.idx != null) return
  const start = location.hash
  const root = `${location.pathname}${location.search}#/`
  let idx = 0
  // Opened again in the same window (sharing text to the app): the first exit entry is still further back.
  let built = false
  try { built = !!sessionStorage.getItem(BUILT); sessionStorage.setItem(BUILT, '1') } catch { /* storage blocked */ }
  if (built) history.replaceState({ usr: null, key: 'home', idx }, '', root)
  else {
    history.replaceState({ usr: { exit: true }, key: 'exit', idx }, '', root)
    history.pushState({ usr: null, key: 'home', idx: ++idx }, '', root)
  }
  if (!/^#?\/?$/.test(start)) history.pushState({ usr: null, key: 'start', idx: ++idx }, '', start)
}

/** Android Chrome's way to receive Back without a history entry. On a computer, Esc does the same. */
interface CloseWatcher { onclose: (() => void) | null; destroy(): void }
declare global { interface Window { CloseWatcher?: new () => CloseWatcher } }

/** Calls [onClose] when Back (or Esc) is pressed. @return stops watching, or null if the browser can't do this. */
export function watchClose(onClose: () => void): (() => void) | null {
  if (!window.CloseWatcher) return null
  const w = new window.CloseWatcher()
  w.onclose = onClose
  return () => w.destroy()
}
