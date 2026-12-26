import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { connectorUrl, decide } from '../../data/connector'
import { useApp } from '../../data/hooks'
import { useI18n } from '../../i18n'
import type { StringKey } from '../../i18n/strings'
import { TopBar } from '../components/common'
import { Icon } from '../components/icons'
import { Loading } from './Home'

/** Where Claude sends people to approve access to their lists. */
export function ConnectScreen() {
  const { t } = useI18n()
  const { user } = useApp()
  const nav = useNavigate()
  const { request = '' } = useParams()
  const [app, setApp] = useState('')
  const [error, setError] = useState<StringKey | null>(connectorUrl ? null : 'connect_expired')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!connectorUrl) return
    let on = true
    setApp('')
    setError(null)
    decide(request).then(
      r => { if (on) { if (r.app) setApp(r.app); else setError('connect_expired') } },
      () => { if (on) setError('connect_unreachable') },
    )
    return () => { on = false }
  }, [request])

  const answer = async (decision: 'allow' | 'deny') => {
    setBusy(true)
    try {
      const r = await decide(request, decision)
      if (r.redirect) { location.assign(r.redirect); return }
      setError(r.error === 'signed_out' ? 'connect_signed_out' : 'connect_expired')
    } catch { setError('connect_unreachable') }
    setBusy(false)
  }

  return (
    <div className="screen">
      <TopBar title={t('connect_title')} back={() => nav('/', { replace: true })} />
      {error ? <div className="content pad stack"><p className="error-text" role="alert" data-testid="connect_error">{t(error)}</p></div>
        : !app ? <Loading /> : (
          <>
            <div className="content pad stack narrow" data-testid="connect_request">
              <h2 style={{ margin: '12px 0 0' }}>{t('connect_question', app)}</h2>
              <div className="muted">{t('connect_as', user.email)}</div>
              <div className="stack" style={{ gap: 10 }}>
                <div className="grant"><Icon name="check" /><span>{t('connect_can_read')}</span></div>
                <div className="grant"><Icon name="check" /><span>{t('connect_can_change')}</span></div>
                <div className="grant"><Icon name="close" /><span>{t('connect_cannot')}</span></div>
              </div>
              <div className="muted small">{t('connect_warning')}</div>
            </div>
            <div className="bottom-bar stack" style={{ gap: 8 }}>
              <button className="btn block" disabled={busy} onClick={() => void answer('allow')} data-testid="connect_allow">{t('connect_allow')}</button>
              <button className="btn block text" disabled={busy} onClick={() => void answer('deny')} data-testid="connect_deny">{t('connect_deny')}</button>
            </div>
          </>
        )}
    </div>
  )
}
