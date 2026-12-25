import { useState } from 'react'
import { addToClaudeUrl, createKey, mcpUrl } from '../../data/connector'
import { useApp, useConnections } from '../../data/hooks'
import type { Connection } from '../../data/repo'
import { useI18n } from '../../i18n'
import { Dialog, IconButton, useSnackbar } from './common'

/** Settings section: connect Claude or another assistant, see what is connected, disconnect. */
export function Assistants() {
  const { t, date } = useI18n()
  const { repo } = useApp()
  const snack = useSnackbar()
  const connections = useConnections()
  const [key, setKey] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [leaving, setLeaving] = useState<Connection | null>(null)
  const label = (c: Connection) => (c.app === 'key' ? t('assistant_key') : c.app)

  const makeKey = async () => {
    setBusy(true)
    try { setKey(await createKey()) } catch { snack(t('connect_unreachable')) }
    setBusy(false)
  }
  const disconnect = async (c: Connection) => {
    setLeaving(null)
    try { await repo.disconnect(c.id); snack(t('disconnected')) } catch { snack(t('disconnect_failed')) }
  }

  return (
    <>
      <div className="section-title">{t('assistants')}</div>
      <div className="panel"><div className="setting" data-testid="assistants">
        <div className="muted small">{t('assistants_explain')}</div>
        {connections?.map(c => (
          <div key={c.id} className="row-flex" data-testid="connection">
            <div style={{ flex: 1, minWidth: 0 }}>
              <div>{label(c)}</div>
              <div className="muted small">{t('connected_on', date(c.createdAt))}</div>
            </div>
            <button className="btn text" onClick={() => setLeaving(c)} data-testid="disconnect">{t('disconnect')}</button>
          </div>
        ))}
        <a className="btn tonal" href={addToClaudeUrl} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }} data-testid="connect_claude">{t('connect_claude')}</a>
        <button className="btn outline" onClick={() => void makeKey()} disabled={busy} data-testid="connect_other">{t('connect_other')}</button>
      </div></div>
      {key && (
        <Dialog title={t('connect_other')} onClose={() => setKey(null)} testId="key_dialog"
          actions={<button className="btn" onClick={() => setKey(null)} data-testid="key_done">{t('done')}</button>}>
          <div className="stack">
            <div className="muted small">{t('key_explain')}</div>
            <Copyable label={t('key_address')} value={mcpUrl} testId="key_address" />
            <Copyable label={t('key_secret')} value={key} testId="key_secret" />
            <div className="muted small">{t('key_warning')}</div>
          </div>
        </Dialog>
      )}
      {leaving && (
        <Dialog title={t('disconnect_question', label(leaving))} onClose={() => setLeaving(null)} testId="disconnect_dialog"
          actions={<>
            <button className="btn text" onClick={() => setLeaving(null)}>{t('cancel')}</button>
            <button className="btn text danger" onClick={() => void disconnect(leaving)} data-testid="disconnect_confirm">{t('disconnect')}</button>
          </>}>
          <div className="muted">{t('disconnect_explain')}</div>
        </Dialog>
      )}
    </>
  )
}

function Copyable({ label, value, testId }: { label: string; value: string; testId: string }) {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)
  const copy = () => navigator.clipboard?.writeText(value).then(() => setCopied(true), () => {})
  return (
    <label>
      <div className="muted small">{label}</div>
      <div className="row-flex">
        <input className="input" readOnly value={value} dir="ltr" onFocus={e => e.target.select()} data-testid={testId} />
        <IconButton icon={copied ? 'check' : 'copy'} label={t('copy')} onClick={() => void copy()} testId={`${testId}_copy`} />
      </div>
    </label>
  )
}
