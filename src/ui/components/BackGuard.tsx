import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { isAndroid, watchClose } from '../../data/back'
import { useI18n } from '../../i18n'
import { useSnackbar } from './common'

/** How long the "press back again" message, and with it the way out, lasts. */
const EXIT_MS = 3000

/** Makes Android's Back go through the app's screens, and warn before it leaves the app (see data/back.ts). */
export function BackGuard() {
  const { key, state } = useLocation()
  const nav = useNavigate()
  const { t } = useI18n()
  const snack = useSnackbar()
  const leaving = isAndroid && !!(state as { exit?: boolean } | null)?.exit

  // On the exit entry the next Back leaves. Otherwise return to the home entry on top of it.
  useEffect(() => {
    if (!leaving) return
    snack(t('back_to_exit'))
    const timer = setTimeout(() => history.forward(), EXIT_MS)
    // A tap means they're staying. Put home back right now, so whatever the tap opens lands on top of it.
    const stay = () => { clearTimeout(timer); nav('/') }
    addEventListener('click', stay, { capture: true, once: true })
    return () => { clearTimeout(timer); removeEventListener('click', stay, { capture: true }) }
  }, [leaving, nav, snack, t])

  // Until the first tap, Chrome's Back skips screens the app opened by itself (like the list at launch) and
  // would close the app. So catch it and step back from here.
  useEffect(() => {
    if (!isAndroid || leaving || navigator.userActivation?.hasBeenActive) return
    const stop = watchClose(() => history.back())
    if (!stop) return
    addEventListener('click', stop, { capture: true, once: true })
    return () => { stop(); removeEventListener('click', stop, { capture: true }) }
  }, [key, leaving])

  return null
}
