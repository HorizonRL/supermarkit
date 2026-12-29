import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { noteLaunch } from './data/launch'
import { captureSharedText } from './data/sharedText'
import './styles.css'

/**
 * The app lives on the same site as Firebase sign-in (see README). Copies served elsewhere, like the
 * old GitHub Pages address, forward there so sign-in works in every browser, including iPhones.
 */
const canonical = import.meta.env.VITE_CANONICAL_ORIGIN
if (canonical && location.origin !== canonical) {
  location.replace(`${canonical}/${location.search}${location.hash}`)
} else {
  captureSharedText()
  noteLaunch()
  noteKeyboard()
  render()
}

/** iPhones lay the keyboard over the page instead of making it smaller: tell the styles how much it covers. */
function noteKeyboard() {
  const v = window.visualViewport
  v?.addEventListener('resize', () => {
    // Pinch-zooming shrinks it too.
    const covered = v.scale > 1.01 ? 0 : Math.max(0, innerHeight - v.height)
    document.documentElement.style.setProperty('--keyboard', `${covered}px`)
  })
}

function render() {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}
