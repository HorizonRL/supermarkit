import { type KeyboardEvent as KeyDown, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { useApp, useFrequent, useScreenOn, useStores, useTrip, useWide } from '../../data/hooks'
import { updateSettings, useSettings } from '../../data/settings'
import {
  canMarkItems, canTransition, filterTrip, type FinishMode, type Progress, formatQuantity, groupByStoreOrder, learnItemOrder, onTap, onToggleNotFound, parsePrice,
  progress, stepFor, type TripItem, tripItems,
} from '../../domain/session'
import { QuickAdd } from '../../domain/quickAdd'
import { findDuplicate, resolveItem } from '../../domain/suggestions'
import { useI18n } from '../../i18n'
import { type Category, type ItemState, type SessionState, type ShoppingSession, type Store } from '../../model'
import {
  CategoryHeader, Dialog, EmptyState, IconButton, ItemThumb, Menu, Sheet, StopwatchBadge, TopBar, useFolded, useSnackbar,
} from '../components/common'
import { Icon } from '../components/icons'
import { useSlashKey } from '../components/useSlashKey'
import { PriceField } from './Trips'

const SETTLE_MS = 1500

export function TripScreen() {
  const { listId = '', sessionId = '' } = useParams()
  const entry = useMemo(() => ({ listId, sessionId }), [listId, sessionId])
  const { t, unit, category, plural } = useI18n()
  const { repo, user } = useApp()
  const nav = useNavigate()
  const snack = useSnackbar()
  const settings = useSettings()
  const stores = useStores() ?? []
  const { entrySession, parts } = useTrip(entry)

  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  useSlashKey(searchRef)
  const [cats, setCats] = useState<Set<Category>>(new Set())
  const frequent = useFrequent() ?? []
  // Back from adding a store: go on choosing.
  const { state: came, pathname } = useLocation()
  const pickStore = !!(came as { pickStore?: boolean } | null)?.pickStore
  const [dialog, setDialog] = useState<'finish' | 'store' | 'cancel' | null>(pickStore ? 'store' : null)
  useEffect(() => { if (pickStore) nav(pathname, { replace: true }) }, [pickStore, nav, pathname])
  const [actionsFor, setActionsFor] = useState<TripItem | null>(null)
  const [tookFor, setTookFor] = useState<TripItem | null>(null)
  const leaving = useRef(false)
  const [folded, toggleFold] = useFolded(`trip.${sessionId}`)
  /** Just-marked rows stay put until the taps pause, so the next row doesn't slide under the finger. */
  const [settling, setSettling] = useState<Set<string>>(new Set())
  const settleTimer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(settleTimer.current), [])

  // Parts this user can see, fully loaded, in trip order.
  const loaded = parts.filter(p => p.session && p.items && p.list)
  const sessions = loaded.map(p => p.session!) as ShoppingSession[]
  const lead = sessions[0] ?? entrySession ?? null
  const state: SessionState | undefined = lead?.state
  const multi = loaded.length > 1

  const rows = useMemo(() => tripItems(loaded.map(p => ({ session: p.session!, items: p.items! }))), [loaded])
  const listOf = (id: string) => loaded.find(p => p.part.listId === id)?.list
  const p = progress(rows)
  const matching = filterTrip(rows, query, cats)
  // What's been dealt with moves down, so what's next is always near the top.
  const inPlace = (r: TripItem) => state === 'FINISHED' || r.state === 'NOT_PICKED' || settling.has(r.key)
  const visible = matching.filter(inPlace)
  const missing = matching.filter(r => !inPlace(r) && r.state === 'NOT_FOUND')
  const cart = matching.filter(r => !inPlace(r) && r.state === 'PICKED').sort((a, b) => (b.pickedAt ?? 0) - (a.pickedAt ?? 0))
  const wide = useWide()
  const cartOpen = wide || folded.has('cart_open') || !!query.trim()
  useScreenOn(state === 'SHOPPING')
  const order = lead?.categoryOrder ?? []
  const groups = groupByStoreOrder(visible, order, r => r.item, lead?.itemOrder)
  const route = groupByStoreOrder(rows, order, r => r.item)
    .map(g => ({ category: g.category, total: g.items.length, done: g.items.filter(r => r.state !== 'NOT_PICKED').length }))

  // Someone cancelled the trip: leave the screen for everyone following it.
  const seen = useRef(false)
  useEffect(() => {
    if (entrySession) seen.current = true
    else if (entrySession === null && seen.current && !leaving.current) nav(-1)
  }, [entrySession, nav])

  if (!lead || !state) {
    return <div className="screen"><TopBar back title="" />{entrySession === null && <EmptyState icon="cart" title={t('no_matches')} />}</div>
  }

  const partOf = (r: TripItem) => ({ listId: r.listId, sessionId: loaded.find(x => x.part.listId === r.listId)!.part.sessionId })
  /** Marking an item while still preparing simply starts the shopping: nothing is ever blocked. */
  const ensureShopping = () => {
    if (canMarkItems(state)) return
    void repo.setTripState(sessions, 'SHOPPING')
    snack(t('auto_started'))
  }
  const hold = (r: TripItem) => {
    setSettling(s => new Set(s).add(r.key))
    clearTimeout(settleTimer.current)
    settleTimer.current = setTimeout(() => setSettling(new Set()), SETTLE_MS)
  }
  const mark = (r: TripItem, to: ItemState) => {
    ensureShopping()
    buzz()
    hold(r)
    void repo.setItemState(partOf(r), r.item.id, to)
    if (to !== 'NOT_PICKED') {
      snack(`${r.item.name}: ${t(to === 'PICKED' ? 'in_cart' : 'didnt_find')}`, {
        label: t('undo'), run: () => void repo.setItemState(partOf(r), r.item.id, r.state, r.pickedQty, r.pickedAt),
      })
    }
  }
  const buzz = () => navigator.vibrate?.(12)
  const tap = (r: TripItem) => mark(r, onTap(r.state))
  const notFound = (r: TripItem) => mark(r, onToggleNotFound(r.state))
  const noNeed = (r: TripItem) => {
    void repo.setNoNeed(r.listId, r.item.id, true)
    void repo.setItemState(partOf(r), r.item.id, 'NOT_PICKED')
    snack(t('marked_no_need', r.item.name), { label: t('undo'), run: () => void repo.setNoNeed(r.listId, r.item.id, false) })
  }
  const moveTo = (s: SessionState) => { if (canTransition(state, s)) void repo.setTripState(sessions, s) }

  const title = loaded.map(x => `${x.list!.emoji} ${x.list!.name}`).join(' + ')
  // In a multi-list trip each row shows its list: by icon when they differ, by name otherwise.
  const emojisUnique = new Set(loaded.map(x => x.list!.emoji)).size === loaded.length
  const badgeOf = (id: string) => { const l = listOf(id); return l ? (emojisUnique ? l.emoji : l.name) : undefined }

  /** Something remembered in the store goes on the list too, so everyone following sees it. */
  const addHere = async (partListId: string) => {
    const part = loaded.find(x => x.part.listId === partListId)!
    const item = resolveItem(QuickAdd.parseOne(query.trim()), frequent)
    setQuery('')
    setSearching(false)
    setCats(new Set())
    await repo.addOrMerge(partListId, part.items!, [item])
    snack(t('added_to_trip', item.name))
  }
  const typed = query.trim() ? QuickAdd.parseOne(query.trim()).name : ''
  const canAdd = !!typed && state !== 'FINISHED' && !findDuplicate(rows.map(r => r.item), typed)

  const row = (r: TripItem) => (
    <TripRow key={r.key} row={r} enabled={state === 'SHOPPING'} listEmoji={multi ? badgeOf(r.listId) : undefined}
      onTap={() => tap(r)} onMore={() => setActionsFor(r)} />
  )

  const status = <div className={`status ${state}`} data-testid="session_status">
      <div className="state">
        <span className="big" data-testid={state === 'SHOPPING' ? 'progress_text' : 'session_state'}>
          {state === 'SHOPPING' && p.total > 0 ? (p.remaining ? plural('left_n', p.remaining) : t('none_left')) : t(state === 'PREPARE' ? 'state_prepare' : state === 'SHOPPING' ? 'state_shopping' : 'state_finished')}
        </span>
        {settings.showStopwatch && (lead.shoppingStartedAt != null || lead.shoppingElapsedMs > 0) && <StopwatchBadge session={lead} />}
      </div>
      {/* The way through the store: a stretch per aisle, filling up as its items are dealt with. */}
      {state === 'PREPARE' ? <div className="muted">{t('prepare_explain')}</div> : p.total > 0 && (
        <div className="route" role="progressbar" aria-label={t('progress_done', p.done, p.total)} aria-valuenow={p.done} aria-valuemax={p.total}>
          {route.map(a => <div key={a.category} data-aisle={a.category} style={{ flex: a.total }}><div style={{ width: `${(a.done / a.total) * 100}%` }} /></div>)}
        </div>
      )}
      {(state !== 'PREPARE' || lead.startedBy !== user.uid) && (
        <div className="muted small status-line">
          {state !== 'PREPARE' && p.total > 0 && <span data-testid="picked_text">{t('picked_n', p.picked, p.total)}</span>}
          {p.notFound > 0 && <span style={{ color: 'var(--error)' }}>{t('missing_n', p.notFound)}</span>}
          {lead.startedBy !== user.uid && <span>{t('started_by', lead.startedByName)}</span>}
        </div>
      )}
    </div>
  const onEnter = (e: KeyDown) => { if (e.key === 'Enter' && canAdd && !multi) void addHere(loaded[0].part.listId) }
  const search = searching && (
      <div className="pad" style={{ marginBottom: 6 }}>
        <input className="input" value={query} onChange={e => setQuery(e.target.value)} onKeyDown={onEnter} placeholder={t('search_or_add')} aria-label={t('search_or_add')} enterKeyHint="done" data-testid="session_search" type="search" autoFocus />
      </div>
    )
  const adding = canAdd && (
    <div className="add-here">
      {loaded.map(x => (
        <button key={x.part.listId} className="btn block" onClick={() => void addHere(x.part.listId)} data-testid="add_to_trip">
          <Icon name="add" /><span className="clip">{multi ? t('add_to_trip_list', typed, `${x.list!.emoji} ${x.list!.name}`) : t('add_to_trip', typed)}</span>
        </button>
      ))}
    </div>
  )
  // Aisles to choose from come with the search; without it the next items get the room.
  const chips = searching && route.length > 1 && (
      <div className="chips pad" style={{ paddingBottom: 0 }}>
        {route.map(a => (
          <button key={a.category} className={`chip${cats.has(a.category) ? ' on' : a.done === a.total ? ' done' : ''}`} data-aisle={a.category}
            data-testid={`filter_${a.category}`} aria-pressed={cats.has(a.category)} onClick={() => setCats(s => {
              const n = new Set(s)
              if (n.has(a.category)) n.delete(a.category); else n.add(a.category)
              return n
            })}>{a.done === a.total ? <Icon name="tick" /> : <span className="dot" />}{category(a.category)}</button>
        ))}
      </div>
    )
  const done = p.total > 0 && p.remaining === 0 && state !== 'FINISHED' && (
      <div className="done-card" data-testid="all_done">
        <Icon name="check" />
        <div className="title">{t('all_done_title')}</div>
        <div className="muted">{t('all_done_body')}</div>
        {wide && <button className="btn block" onClick={() => setDialog('finish')} data-testid="finish_inline">{t('finish_shopping')}</button>}
      </div>
    )
  const aisles = <>
    {p.total === 0 && <EmptyState icon="cart" title={t('trip_empty_title')} body={t('trip_empty_body')} />}
    {matching.length === 0 && p.total > 0 && !canAdd && <EmptyState icon="search" title={t('no_matches')} />}
    {groups.map(g => (
      <section key={g.category} className="aisle">
        <CategoryHeader category={g.category} count={g.items.length} folded={folded.has(g.category)} onToggle={() => toggleFold(g.category)} />
        {!folded.has(g.category) && <div className="panel">{g.items.map(row)}</div>}
      </section>
    ))}
  </>
  const remember = state !== 'FINISHED' && !query.trim() && (
    <button className="note-link" data-testid="remember" onClick={() => {
      if (wide) { searchRef.current?.focus(); return }
      setSearching(true)
      scrollTo({ top: 0 })
    }}><Icon name="add" />{t('forgot_something')}</button>
  )
  const handled = <>
    {missing.length > 0 && (
      <section data-testid="missing_section">
        <div className="collapse-header"><span>{t('didnt_find')} ({missing.length})</span></div>
        <div className="panel">{missing.map(row)}</div>
      </section>
    )}
    {cart.length > 0 && (
      <section data-testid="cart_section">
        <button className="collapse-header" onClick={() => toggleFold('cart_open')} aria-expanded={cartOpen} data-testid="cart_toggle">
          <span>{t('in_cart')} ({cart.length})</span>
          <Icon name="expand" className={cartOpen ? 'rot' : ''} />
        </button>
        {cartOpen && <div className="panel">{cart.map(row)}</div>}
      </section>
    )}
  </>
  const action = state !== 'FINISHED' && (state === 'PREPARE'
            ? <button className="btn block" onClick={() => moveTo('SHOPPING')} data-testid="go_shopping">{t('go_shopping')}</button>
            : <button className="btn block" onClick={() => setDialog('finish')} data-testid="finish_shopping">{t('finish_shopping')}</button>)

  return (
    <div className="screen">
      <TopBar
        back
        title={title}
        subtitle={state !== 'FINISHED'
          ? <button className="store-switch" onClick={() => setDialog('store')} data-testid="session_store_name"><Icon name="store" /><span className="clip">{lead.storeName ?? t('which_store')}</span><Icon name="expand" /></button>
          : <span data-testid="session_store_name">{lead.storeName ?? t('default_order')}</span>}
        actions={<>
          {wide && <input ref={searchRef} className="input top-search" value={query} onChange={e => setQuery(e.target.value)} onKeyDown={onEnter} placeholder={t('search_or_add')} aria-label={t('search_or_add')} type="search" data-testid="session_search" />}
          {!wide && <IconButton icon="search" label={t('search_or_add')} on={searching} testId="search_toggle" onClick={() => { setSearching(!searching); setQuery(''); setCats(new Set()) }} />}
          {state !== 'FINISHED' && (
            <Menu testId="session_menu" items={[
              { icon: 'store', label: t('change_store'), onClick: () => setDialog('store'), testId: 'change_store' },
              state === 'SHOPPING' && { label: t('back_to_prepare'), onClick: () => moveTo('PREPARE') },
              { icon: 'close', label: t('cancel_session'), onClick: () => setDialog('cancel'), testId: 'cancel_session', danger: true },
            ]} />
          )}
        </>}
      />

      <div className="content">
        {wide ? (
          <div className="cols">
            <div className="lead">{adding}<div className="aisles">{aisles}</div>{remember}</div>
            <aside className="side">{status}{!done && action}{done}{handled}</aside>
          </div>
        ) : <>{status}{search}{chips}{adding}{done}{aisles}{remember}{handled}</>}
      </div>

      {!wide && action && <div className="bottom-bar">{action}</div>}

      {actionsFor && (
        <Sheet onClose={() => setActionsFor(null)} label={t('item_actions')}>
          <h2>{actionsFor.item.name}</h2>
          <div className="option-list">
            <button data-testid="action_not_found" onClick={() => { notFound(actionsFor); setActionsFor(null) }}>
              <Icon name="searchOff" />{t('didnt_find')}
            </button>
            {actionsFor.item.quantity > stepFor(actionsFor.item.unit) / 2 && (
              <button data-testid="action_took_less" onClick={() => { setTookFor(actionsFor); setActionsFor(null) }}>
                <Icon name="remove" />{t('took_less')}
              </button>
            )}
            <button data-testid="action_no_need" onClick={() => { noNeed(actionsFor); setActionsFor(null) }}>
              <Icon name="removeCart" />{t('no_need')}
            </button>
          </div>
        </Sheet>
      )}
      {tookFor && (
        <TookLessDialog row={tookFor} unitLabel={unit(tookFor.item.unit)} onClose={() => setTookFor(null)} onSave={q => {
          const full = q >= tookFor.item.quantity
          ensureShopping()
          hold(tookFor)
          void repo.setItemState(partOf(tookFor), tookFor.item.id, 'PICKED', full ? null : q, tookFor.pickedAt)
          setTookFor(null)
        }} />
      )}
      {dialog === 'finish' && (
        <FinishDialog multi={multi} progress={p} onClose={() => setDialog(null)} onConfirm={async (price, mode) => {
          setDialog(null)
          leaving.current = true
          updateSettings({ finishMode: mode })
          await repo.finishTrip(loaded.map(x => ({ session: x.session!, rows: rows.filter(r => r.listId === x.part.listId), list: x.list! })), price, mode, settings.shareReceipts)
          // Teach the store (if it's one of mine) where things are, for next time.
          const store = stores.find(s => s.id === lead.storeId)
          if (store) {
            const learned = learnItemOrder(store.itemOrder, rows)
            if (learned !== store.itemOrder) void repo.saveItemOrder(store.id, learned).catch(() => {})
          }
          snack(t('trip_saved'))
          nav(`/list/${loaded[0].part.listId}`, { replace: true })
        }} />
      )}
      {dialog === 'store' && (
        <StorePicker stores={stores} currentId={lead.storeId} onClose={() => setDialog(null)}
          onNew={() => { nav(pathname, { replace: true, state: { pickStore: true } }); nav('/stores/new') }} onPick={s => { void repo.changeTripStore(sessions, s); updateSettings({ lastStoreId: s?.id ?? null }); setDialog(null) }} />
      )}
      {dialog === 'cancel' && (
        <Dialog title={t('cancel_session')} onClose={() => setDialog(null)} actions={<>
          <button className="btn text" onClick={() => setDialog(null)}>{t('keep')}</button>
          <button className="btn destroy" data-testid="confirm_cancel_session" onClick={async () => {
            setDialog(null)
            leaving.current = true
            await repo.cancelTrip(sessions)
            nav(-1)
          }}>{t('cancel_session')}</button>
        </>}>
          <p className="muted">{t('cancel_session_confirm')}</p>
        </Dialog>
      )}
    </div>
  )
}

function TripRow({ row, enabled, listEmoji, onTap, onMore }: {
  row: TripItem; enabled: boolean; listEmoji?: string; onTap: () => void; onMore: () => void
}) {
  const { t, short } = useI18n()
  const picked = row.state === 'PICKED'
  const nf = row.state === 'NOT_FOUND'
  const { item } = row
  const detail = nf ? t('didnt_find')
    : picked && row.pickedQty != null ? t('took_of', formatQuantity(row.pickedQty), short(item.quantity, item.unit))
    // One of something is what anyone would take: only say so when it's more.
    : item.unit === 'unit' && item.quantity === 1 ? '' : short(item.quantity, item.unit)
  return (
    <div className={`row${picked ? ' picked' : ''}`} data-testid={`session_item_${item.name}`} data-state={row.state}>
      <button className={`check${picked ? ' on' : nf ? ' nf' : ''}`} style={{ opacity: enabled || picked || nf ? 1 : 0.4 }}
        onClick={onTap} aria-label={item.name} aria-pressed={picked} data-testid={`state_${item.name}_${row.state}`}>
        <Icon name={picked ? 'check' : nf ? 'searchOff' : 'circle'} />
      </button>
      <div className="trip-open grow" onClick={onTap}>
        {item.picture && <ItemThumb picture={item.picture} category={item.category} size={46} dim={picked} name={item.name} />}
        <div className="name grow">{listEmoji && <span className="list-badge">{listEmoji}</span>}{item.name}</div>
        <div className="trip-amount" style={nf ? { color: 'var(--error)' } : undefined} data-testid={`detail_${item.name}`}>{detail}</div>
      </div>
      <IconButton icon="more" label={t('item_actions')} onClick={onMore} testId={`more_${item.name}`} />
      {item.note.trim() && <div className="trip-note" onClick={onTap} data-testid={`trip_note_${item.name}`}>{item.note.trim()}</div>}
    </div>
  )
}

function TookLessDialog({ row, unitLabel, onClose, onSave }: { row: TripItem; unitLabel: string; onClose: () => void; onSave: (q: number) => void }) {
  const { t, amount } = useI18n()
  const step = stepFor(row.item.unit)
  const start = row.pickedQty ?? Math.max(step, Math.round((row.item.quantity - step) * 1000) / 1000)
  const [text, setText] = useState(formatQuantity(start))
  const q = Number(text.replace(',', '.'))
  const ok = Number.isFinite(q) && q > 0
  const bump = (d: number) => setText(formatQuantity(Math.max(step, Math.round(((ok ? q : start) + d * step) * 1000) / 1000)))
  return (
    <Dialog title={t('took_title')} onClose={onClose} testId="took_dialog" actions={<>
      <button className="btn text" onClick={onClose}>{t('cancel')}</button>
      <button className="btn" disabled={!ok} onClick={() => onSave(q)} data-testid="took_save">{t('save')}</button>
    </>}>
      <p className="muted" style={{ marginTop: 0 }}>{t('took_explain', amount(row.item.quantity, row.item.unit))}</p>
      <div className="row-flex">
        <IconButton icon="remove" label={t('decrease')} onClick={() => bump(-1)} />
        <input className="input" inputMode="decimal" value={text} onChange={e => setText(e.target.value)} style={{ textAlign: 'center' }} data-testid="took_qty" autoFocus />
        <span className="muted">{unitLabel}</span>
        <IconButton icon="add" label={t('increase')} onClick={() => bump(1)} />
      </div>
    </Dialog>
  )
}

function FinishDialog({ multi, progress: p, onClose, onConfirm }: {
  multi: boolean; progress: Progress; onClose: () => void; onConfirm: (price: number | null, mode: FinishMode) => void
}) {
  const { t } = useI18n()
  const { finishMode } = useSettings()
  const [price, setPrice] = useState('')
  const [mode, setMode] = useState<FinishMode>(finishMode)
  const [choosing, setChoosing] = useState(false)
  const paid = parsePrice(price)
  const modes: [FinishMode, string, string][] = [
    ['noNeed', t('fm_no_need'), t('fm_no_need_explain')],
    ['remove', t('fm_remove'), t('fm_remove_explain')],
    ['keep', t('fm_keep'), t('fm_keep_explain')],
  ]
  return (
    <Dialog title={t('finish_shopping')} onClose={onClose} testId="finish_dialog" actions={<>
      <button className="btn text" onClick={onClose}>{t('cancel')}</button>
      <button className="btn" onClick={() => onConfirm(paid, mode)} data-testid="confirm_finish">{t(paid == null ? 'finish_no_price' : 'finish_and_log')}</button>
    </>}>
      <div className="stack">
        <div className="summary-row" data-testid="finish_summary">
          <span>{t('sum_picked', p.picked)}</span>
          {p.notFound > 0 && <span>{t('sum_not_found', p.notFound)}</span>}
          {p.remaining > 0 && <span>{t('sum_left', p.remaining)}</span>}
        </div>
        {p.remaining + p.notFound > 0 && <div className="muted small">{t('finish_left_note')}</div>}
        <PriceField label={multi ? t('total_price_multi') : t('total_price')} value={price} onChange={setPrice} autoFocus />
        <div className="field">
          <span className="label" id="fm_title">{t('fm_title')}</span>
          {/* Usually the same every time: show the last answer, and the others on request. */}
          {!choosing && (
            <button type="button" className="chosen" onClick={() => setChoosing(true)} data-testid="fm_change">
              <span className="grow">{modes.find(m => m[0] === mode)![1]}</span><b>{t('change')}</b>
            </button>
          )}
          {choosing && <div className="choice-list" role="radiogroup" aria-labelledby="fm_title">
            {modes.map(([m, title, explain]) => (
              <button key={m} role="radio" aria-checked={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)} data-testid={`fm_${m}`}>
                <Icon name={mode === m ? 'check' : 'circle'} />
                <span><div>{title}</div><div className="muted small">{explain}</div></span>
              </button>
            ))}
          </div>}
        </div>
      </div>
    </Dialog>
  )
}

function StorePicker({ stores, currentId, onClose, onPick, onNew }: { stores: Store[]; currentId: string | null; onClose: () => void; onNew: () => void; onPick: (s: Store | null) => void }) {
  const { t } = useI18n()
  return (
    <Dialog title={t('change_store')} onClose={onClose} actions={<button className="btn text" onClick={onClose}>{t('close')}</button>}>
      <div className="option-list">
        {[null, ...stores].map(s => (
          <button key={s?.id ?? '-'} role="radio" aria-checked={(s?.id ?? null) === currentId} onClick={() => onPick(s)} data-testid={`pick_store_${s?.name ?? 'none'}`}>
            <Icon name={(s?.id ?? null) === currentId ? 'check' : 'circle'} />
            {s ? s.name : t('no_store_default_order')}
          </button>
        ))}
        <button onClick={onNew} data-testid="pick_new_store"><Icon name="add" />{t('new_store')}</button>
      </div>
    </Dialog>
  )
}
