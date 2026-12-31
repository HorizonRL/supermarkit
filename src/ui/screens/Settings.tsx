import { useState } from 'react'
import { connectorUrl } from '../../data/connector'
import { signOut } from '../../data/auth'
import { isEmulatorMode } from '../../data/firebase'
import { useApp, useLists, useVoiceListId, useWide } from '../../data/hooks'
import { updateSettings, useSettings } from '../../data/settings'
import { useI18n } from '../../i18n'
import type { Language, ThemeMode } from '../../model'
import { Assistants } from '../components/Assistants'
import { Avatar, SwitchRow, TopBar } from '../components/common'
import { Icon } from '../components/icons'

export function SettingsScreen() {
  const { t } = useI18n()
  const { user, repo } = useApp()
  const s = useSettings()
  const wide = useWide()
  const lists = useLists() ?? []
  const voiceListId = useVoiceListId()
  // Turning it off here must not make the setting vanish at once.
  const [voiceTouched, setVoiceTouched] = useState(false)
  const voice = import.meta.env.VITE_KEEP_BRIDGE === 'true' || !!voiceListId || voiceTouched
  const themes: [ThemeMode, string][] = [['light', t('theme_light')], ['dark', t('theme_dark')], ['system', t('theme_system')]]
  const langs: [Language, string][] = [['en', 'English'], ['he', 'עברית']]
  return (
    <div className="screen">
      <TopBar back={!wide} title={t('settings')} />
      <div className="content narrow">
        <div className="section-title">{t('theme')}</div>
        <div className="pad">
          <div className="segmented">
            {themes.map(([k, label]) => <button key={k} className={s.theme === k ? 'on' : ''} onClick={() => updateSettings({ theme: k })} data-testid={`theme_${k}`}>{label}</button>)}
          </div>
        </div>
        <div className="section-title">{t('language')}</div>
        <div className="pad">
          <div className="segmented">
            {langs.map(([k, label]) => <button key={k} className={s.language === k ? 'on' : ''} onClick={() => updateSettings({ language: k })} data-testid={`lang_${k}`}>{label}</button>)}
          </div>
        </div>
        <div className="section-title">{t('session_settings')}</div>
        <div className="panel">
        <SwitchRow title={t('show_stopwatch')} subtitle={t('show_stopwatch_explain')} checked={s.showStopwatch} onChange={v => updateSettings({ showStopwatch: v })} testId="setting_stopwatch" />
        <SwitchRow title={t('show_pace')} subtitle={t('show_pace_explain')} checked={s.showPace} onChange={v => updateSettings({ showPace: v })} testId="setting_pace" />
        <SwitchRow title={t('share_receipts')} subtitle={t('share_receipts_explain')} checked={s.shareReceipts} onChange={v => updateSettings({ shareReceipts: v, dinersOffer: 'answered' })} testId="setting_share_receipts" />
        </div>

        {connectorUrl && <Assistants />}

        {voice && <>
        <div className="section-title">{t('google_home')}</div>
        <div className="panel"><div className="setting">
          <div className="muted small">{t('voice_list_explain')}</div>
          <select className="input" value={voiceListId ?? ''} onChange={e => { setVoiceTouched(true); void repo.setVoiceListId(e.target.value || null) }} aria-label={t('voice_list')} data-testid="voice_list">
            <option value="">{t('voice_list_off')}</option>
            {lists.map(l => <option key={l.id} value={l.id}>{l.emoji} {l.name}</option>)}
          </select>
        </div></div>
        </>}

        <div className="section-title">{t('account')}</div>
        <div className="panel row-flex" style={{ gap: 12, padding: '12px 14px' }}>
          <Avatar name={user.displayName} size={40} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div>{user.displayName}</div>
            <div className="muted small clip" data-testid="account_email">{user.email}</div>
          </div>
          <button className="btn tonal" onClick={() => void signOut()} data-testid="sign_out"><Icon name="logout" />{t('sign_out')}</button>
        </div>
        <p className="hint" style={{ marginTop: 20 }}>{t('install_hint')}</p>
        {isEmulatorMode && <p className="hint">{t('emulator_mode_label')}</p>}
        <p className="hint">v{__APP_VERSION__}</p>
      </div>
    </div>
  )
}
