import { useEffect, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useApp, useListNames, useLists, useWide } from '../../data/hooks'
import { homeList, launch, TRIP_FRESH_MS } from '../../data/launch'
import { useSettings } from '../../data/settings'
import { useI18n } from '../../i18n'
import type { ShoppingList } from '../../model'
import { Avatar, EmptyState, IconButton, NeededCount, Sheet, TopBar, useDraft } from '../components/common'
import { Icon } from '../components/icons'
import { StartTripDialog, tripPath, useStartTrip } from './StartTrip'

export const LIST_EMOJIS = ['🛒', '🥦', '🍎', '🎉', '🍖', '🏠', '🍼', '🐾', '💊', '🧺', '🍷', '☕']

const NO_LISTS: ShoppingList[] = []

export function HomeScreen() {
  const { t } = useI18n()
  const { repo } = useApp()
  const nav = useNavigate()
  const lists = useLists()
  const names = useListNames(lists ?? NO_LISTS)
  const [creating, setCreating] = useState(false)
  const [several, setSeveral] = useState(false)
  const { start, starting } = useStartTrip()
  const { lastListId } = useSettings()
  const wide = useWide()

  // Just opened: go straight to my running trip, or to the list. This screen stays one step back.
  const [opening, setOpening] = useState(launch.pending)
  useEffect(() => {
    if (!launch.pending || !lists) return
    launch.pending = false
    if (wide) { setOpening(false); return }
    const open = async () => {
      const trip = await repo.myActiveTrip(lists, Date.now() - TRIP_FRESH_MS)
      const list = homeList(lists, lastListId)
      const stillHere = /^#?\/?$/.test(location.hash)
      if (stillHere && trip) nav(tripPath(trip.listId, trip.sessionId))
      else if (stillHere && list) nav(`/list/${list.id}`)
      setOpening(false)
    }
    void open()
  }, [lists, lastListId, nav, repo, wide])

  // The list used most comes first, with the main button.
  const main = lists && homeList(lists, lastListId)
  const ordered = main ? [main, ...lists.filter(l => l !== main)] : []

  // A wide screen shows all lists in the sidebar, so go straight to one.
  if (wide && main) return <Navigate to={`/list/${main.id}`} replace />
  if (opening) return <div className="screen"><Loading /></div>

  return (
    <div className="screen">
      <TopBar title={t('my_lists')} actions={<IconButton icon="settings" label={t('settings')} onClick={() => nav('/settings')} testId="settings_button" />} />
      <div className="content">
        {lists && !wide && (
          <button className="message-cta" onClick={() => nav('/add')} data-testid="quick_list">
            <Icon name="message" />
            <span className="grow">
              <div style={{ fontWeight: 600 }}>{t('quick_list_cta')}</div>
              <div className="muted small">{t('quick_list_cta_sub')}</div>
            </span>
            <Icon name="chevron" className="chev" />
          </button>
        )}
        {lists && lists.length === 0 && (
          <EmptyState icon="cart" title={t('no_lists_title')} body={t('no_lists_body')}>
            <button className="btn" onClick={() => setCreating(true)} data-testid="create_first_list"><Icon name="add" />{t('create_first_list')}</button>
          </EmptyState>
        )}
        {lists === undefined && <Loading />}
        {lists && lists.length > 0 && (
          <div className="cards">
            {ordered.map((l, i) => (
              <ListCard key={l.id} list={l} name={names[l.id]} main={i === 0} starting={starting === l.id} onOpen={() => nav(`/list/${l.id}`)}
                onShop={() => (l.activeSessionId ? nav(tripPath(l.id, l.activeSessionId)) : void start(l.id))} />
            ))}
            <div className="list-actions">
              <button className="btn outline" onClick={() => setCreating(true)} data-testid="new_list_fab"><Icon name="add" />{t('new_list')}</button>
              {lists.length > 1 && (
                <button className="btn outline" onClick={() => setSeveral(true)} data-testid="shop_several">{t('shop_several')}</button>
              )}
            </div>
          </div>
        )}
      </div>
      {creating && (
        <NewListSheet
          onClose={() => setCreating(false)}
          onCreate={async (name, emoji) => {
            const id = await repo.createList(name, emoji)
            setCreating(false)
            nav(`/list/${id}`)
          }}
        />
      )}
      {several && <StartTripDialog initialListIds={[]} onClose={() => setSeveral(false)} />}
    </div>
  )
}

function ListCard({ list, name, main, starting, onOpen, onShop }: { list: ShoppingList; name: string; main: boolean; starting: boolean; onOpen: () => void; onShop: () => void }) {
  const { t } = useI18n()
  const shopping = list.activeSessionId != null
  const action = main ? t(shopping ? 'continue_shopping' : 'go_shopping') : t(shopping ? 'resume' : 'shop')
  return (
    <div className={`card list-card${main ? ' main' : ''}`} data-testid={`list_card_${list.name}`}>
      <div className="list-open" role="button" tabIndex={0} onClick={onOpen} onKeyDown={e => e.key === 'Enter' && onOpen()}>
        <div className="list-emoji">{list.emoji}</div>
        <div className="grow">
          <div className="title">{name}</div>
          <div className="muted small"><NeededCount listId={list.id} /></div>
        </div>
        {list.memberEmails.length > 1 && (
          <div className="avatars">
            {list.memberEmails.slice(0, 3).map(e => <Avatar key={e} name={list.memberNames[e] ?? e} />)}
            {list.memberEmails.length > 3 && <span className="muted small" style={{ marginInlineStart: 4 }}>+{list.memberEmails.length - 3}</span>}
          </div>
        )}
      </div>
      <button className={`btn${main ? ' block' : shopping ? '' : ' tonal'}`} onClick={onShop} disabled={starting}
        aria-label={main ? undefined : `${action}: ${name}`}
        data-testid={shopping ? `shopping_now_${list.name}` : `shop_${list.name}`}>
        {main && <Icon name="cart" />}
        {starting ? t('starting') : action}
      </button>
    </div>
  )
}

export function Loading() {
  return <div className="loading" role="progressbar" aria-busy="true"><span /></div>
}

export function NewListSheet({ onClose, onCreate, initialName = '', initialEmoji = LIST_EMOJIS[0], title }: {
  onClose: () => void
  onCreate: (name: string, emoji: string) => void | Promise<void>
  initialName?: string
  initialEmoji?: string
  title?: string
}) {
  const { t, list } = useI18n()
  const draft = useDraft('list')
  const renaming = useState(initialName)
  const [name, setName] = initialName ? renaming : draft
  const [emoji, setEmoji] = useState(initialEmoji)
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    if (busy) return
    setBusy(true)
    try { await onCreate(name.trim() || t('default_list_name'), emoji); if (!initialName) draft[1]('') } finally { setBusy(false) }
  }
  return (
    <Sheet onClose={onClose} label={title ?? t('new_list')}>
      <form className="stack" onSubmit={e => { e.preventDefault(); void submit() }}>
        <h2>{title ?? t('new_list')}</h2>
        <div className="row-flex">
          <span style={{ fontSize: 26 }}>{emoji}</span>
          <input className="input" autoFocus value={name} onChange={e => setName(e.target.value)} placeholder={t('default_list_name')} data-testid="new_list_name" maxLength={80} />
        </div>
        {!initialName && (
          <div className="chips">
            {list('list_name_suggestions').map(s => <button type="button" key={s} className="chip" onClick={() => setName(s)}>{s}</button>)}
          </div>
        )}
        <div className="muted small">{t('pick_icon')}</div>
        <div className="chips wrap">
          {LIST_EMOJIS.map(e => (
            <button type="button" key={e} className={`chip emoji${e === emoji ? ' on' : ''}`} aria-pressed={e === emoji} onClick={() => setEmoji(e)}>{e}</button>
          ))}
        </div>
        <button className="btn block" type="submit" disabled={busy} data-testid="create_list_button">{initialName ? t('save') : t('create_and_add_items')}</button>
      </form>
    </Sheet>
  )
}
