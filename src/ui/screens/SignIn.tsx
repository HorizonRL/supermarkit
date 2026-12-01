import { useEffect, useState } from 'react'
import { finishRedirectSignIn, signInWithGoogle } from '../../data/auth'
import { isEmulatorMode } from '../../data/firebase'
import { useI18n } from '../../i18n'

export function SignInScreen() {
  const { t } = useI18n()
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // After a redirect sign-in, show why it failed instead of silently landing back here.
  useEffect(() => {
    finishRedirectSignIn().catch(e => setError(t('signin_failed', (e as { code?: string }).code ?? String(e))))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const signIn = async () => {
    setBusy(true)
    setError(null)
    try {
      await signInWithGoogle()
    } catch (e) {
      const code = (e as { code?: string }).code
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') setError(t('signin_failed', code ?? String(e)))
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="signin">
      <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" />
      <h1>{t('app_name')}</h1>
      <p className="muted" style={{ maxWidth: 360 }}>{t('signin_tagline')}</p>
      <button className="btn block" style={{ maxWidth: 320 }} onClick={signIn} disabled={busy} data-testid="google_sign_in">
        <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
          <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
          <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
          <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
          <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
        </svg>
        {t('signin_google')}
      </button>
      {error && <div className="error-text">{error}</div>}
      {isEmulatorMode && <p className="muted small" style={{ maxWidth: 360 }}>{t('signin_emulator_note')}</p>}
    </main>
  )
}
