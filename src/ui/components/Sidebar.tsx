import { useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useApp, useListNames, useLists } from '../../data/hooks'
import { useI18n } from '../../i18n'
import { NewListSheet } from '../screens/Home'
import { StartTripDialog } from '../screens/StartTrip'
import { Avatar, NeededCount } from './common'
import { Icon, type IconName } from './icons'

const PAGES: [string, IconName, 'tab_trips' | 'stores' | 'tab_spending'][] = [
  ['/trips', 'receipt', 'tab_trips'],
  ['/stores', 'store', 'stores'],
  ['/spending', 'insights', 'tab_spending'],
]

/** Wide screens: every list and page one click away, always. Takes the place of the home screen and the bottom tabs. */
export function Sidebar() {
  const { t } = useI18n()
  const { repo, user } = useApp()
  const nav = useNavigate()
  const { pathname } = useLocation()
  // Oldest first, so a list keeps its place however it's used.
  const lists = [...(useLists() ?? [])].sort((a, b) => a.createdAt - b.createdAt)
  const names = useListNames(lists)
  const [creating, setCreating] = useState(false)
  const [several, setSeveral] = useState(false)
  // A list stays marked on its own pages: history, prices and trip.
  const listId = /^\/(?:list|trip)\/([^/]+)/.exec(pathname)?.[1]

  return (
    <nav className="sidebar" aria-label={t('app_name')}>
      <div className="brand"><img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" />{t('app_name')}</div>

      <div className="side-title">{t('my_lists')}</div>
      {lists.map(l => (
        <Link key={l.id} to={`/list/${l.id}`} className={`side-link${l.id === listId ? ' active' : ''}`} aria-current={l.id === listId ? 'page' : undefined}
          data-testid={`side_list_${l.name}`}>
          <span className="side-emoji">{l.emoji}</span>
          <span className="grow clip">{names[l.id]}</span>
          {l.activeSessionId
            ? <span className="side-live" title={t('shopping_now')}><Icon name="cart" /></span>
            : <span className="side-count"><NeededCount listId={l.id} short /></span>}
        </Link>
      ))}
      <button className="side-link quiet" onClick={() => setCreating(true)} data-testid="side_new_list"><Icon name="add" />{t('new_list')}</button>
      <button className="side-link quiet" onClick={() => nav('/add', { state: { listId } })} data-testid="side_message"><Icon name="message" />{t('quick_list_cta')}</button>
      {lists.length > 1 && (
        <button className="side-link quiet" onClick={() => setSeveral(true)} data-testid="side_several"><Icon name="cart" />{t('shop_several')}</button>
      )}

      <hr />
      {PAGES.map(([to, icon, label]) => (
        <NavLink key={to} to={to} className={({ isActive }) => `side-link${isActive ? ' active' : ''}`} data-testid={`side_${label}`}>
          <Icon name={icon} />{t(label)}
        </NavLink>
      ))}

      <span className="spacer" />
      <NavLink to="/settings" className={({ isActive }) => `side-link${isActive ? ' active' : ''}`} data-testid="side_settings">
        <Avatar name={user.displayName} />
        <span className="grow clip">{user.displayName}</span>
        <Icon name="settings" />
      </NavLink>

      {creating && (
        <NewListSheet onClose={() => setCreating(false)} onCreate={async (name, emoji) => {
          const id = await repo.createList(name, emoji)
          setCreating(false)
          nav(`/list/${id}`)
        }} />
      )}
      {several && <StartTripDialog initialListIds={[]} onClose={() => setSeveral(false)} />}
    </nav>
  )
}
