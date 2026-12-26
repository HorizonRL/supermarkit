import { useEffect, useMemo, useState } from 'react'
import { HashRouter, Navigate, NavLink, Route, Routes, useParams } from 'react-router-dom'
import { watchUser } from './data/auth'
import { prepareBack } from './data/back'
import { db } from './data/firebase'
import { AppContext, useWide } from './data/hooks'
import { ShoppingRepo } from './data/repo'
import { useSettings } from './data/settings'
import { runVoiceInbox } from './data/voiceInbox'
import { useI18n } from './i18n'
import type { AppUser } from './model'
import { BackGuard } from './ui/components/BackGuard'
import { SnackbarHost } from './ui/components/common'
import { Sidebar } from './ui/components/Sidebar'
import { Icon, type IconName } from './ui/components/icons'
import { ConnectScreen } from './ui/screens/Connect'
import { HomeScreen } from './ui/screens/Home'
import { ListEditorScreen } from './ui/screens/ListEditor'
import { PricesScreen } from './ui/screens/Prices'
import { QuickListScreen } from './ui/screens/QuickList'
import { SettingsScreen } from './ui/screens/Settings'
import { SignInScreen } from './ui/screens/SignIn'
import { SpendingScreen } from './ui/screens/Spending'
import { StoreEditorScreen, StoresScreen } from './ui/screens/Stores'
import { TripScreen } from './ui/screens/Trip'
import { HistoryScreen, TripsScreen } from './ui/screens/Trips'

function useThemeAndLanguage() {
  const { theme } = useSettings()
  const { lang, dir } = useI18n()
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches)
  useEffect(() => {
    const m = matchMedia('(prefers-color-scheme: dark)')
    const h = () => setSystemDark(m.matches)
    m.addEventListener('change', h)
    return () => m.removeEventListener('change', h)
  }, [])
  const dark = theme === 'dark' || (theme === 'system' && systemDark)
  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = dark ? 'dark' : 'light'
    root.lang = lang
    root.dir = dir
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#11161d' : '#edf0f4')
  }, [dark, lang, dir])
}

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    addEventListener('online', on)
    addEventListener('offline', off)
    return () => { removeEventListener('online', on); removeEventListener('offline', off) }
  }, [])
  return online
}

const TABS: [string, IconName, 'tab_lists' | 'tab_trips' | 'stores' | 'tab_spending'][] = [
  ['/', 'cart', 'tab_lists'],
  ['/trips', 'receipt', 'tab_trips'],
  ['/stores', 'store', 'stores'],
  ['/spending', 'insights', 'tab_spending'],
]

function Tabs({ children }: { children: React.ReactNode }) {
  const { t } = useI18n()
  if (useWide()) return <div className="tabbed">{children}</div>
  return (
    <>
      {children}
      <nav className="bottom-nav">
        {TABS.map(([to, icon, label]) => (
          <NavLink key={to} to={to} end className={({ isActive }) => (isActive ? 'active' : '')} data-testid={`tab_${label.replace('tab_', '')}`}
            style={{ flex: 1, textDecoration: 'none', color: 'inherit' }}>
            {({ isActive }) => (
              <button tabIndex={-1} className={isActive ? 'active' : ''} style={{ width: '100%' }}>
                <span className="pill"><Icon name={icon} /></span>
                {t(label)}
              </button>
            )}
          </NavLink>
        ))}
      </nav>
    </>
  )
}

/** Each list gets a fresh editor: the sidebar switches straight from one to another. */
function ListRoute() {
  return <ListEditorScreen key={useParams().listId} />
}

export function App() {
  useThemeAndLanguage()
  const { t } = useI18n()
  const online = useOnline()
  const wide = useWide()
  const [user, setUser] = useState<AppUser | null | undefined>(undefined)
  useEffect(() => watchUser(u => { if (u) prepareBack(); setUser(u) }), [])

  const ctx = useMemo(() => (user ? { user, repo: new ShoppingRepo(db, () => user) } : null), [user])

  // Items said to a Google Home speaker arrive via the Keep bridge; add them while the app is open.
  useEffect(() => (ctx ? runVoiceInbox(ctx.repo) : undefined), [ctx])

  if (user === undefined) return <div className="app" />
  if (!ctx) return <div className="app"><SignInScreen /></div>

  return (
    <AppContext.Provider value={ctx}>
      <SnackbarHost>
        <HashRouter>
          <BackGuard />
          <div className={`app${wide ? ' wide' : ''}`}>
            {wide && <Sidebar />}
            <div className="page">
            {!online && <div className="offline" role="status">{t('offline')}</div>}
            <Routes>
              <Route path="/" element={<Tabs><HomeScreen /></Tabs>} />
              <Route path="/trips" element={<Tabs><TripsScreen /></Tabs>} />
              <Route path="/stores" element={<Tabs><StoresScreen tab /></Tabs>} />
              <Route path="/spending" element={<Tabs><SpendingScreen /></Tabs>} />
              <Route path="/add" element={<QuickListScreen />} />
              <Route path="/connect/:request?" element={<ConnectScreen />} />
              <Route path="/settings" element={<SettingsScreen />} />
              <Route path="/stores/:storeId" element={<StoreEditorScreen />} />
              <Route path="/list/:listId" element={<ListRoute />} />
              <Route path="/list/:listId/history" element={<HistoryScreen />} />
              <Route path="/list/:listId/prices" element={<PricesScreen />} />
              <Route path="/trip/:listId/:sessionId" element={<TripScreen />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            </div>
          </div>
        </HashRouter>
      </SnackbarHost>
    </AppContext.Provider>
  )
}
