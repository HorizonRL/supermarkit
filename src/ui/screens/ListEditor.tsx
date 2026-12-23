import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useApp, useFrequent, useItems, useList, useSession } from '../../data/hooks'
import { updateSettings, useSettings } from '../../data/settings'
import type { AddResult } from '../../data/repo'
import { QuickAdd } from '../../domain/quickAdd'
import { groupForEditing, stepFor } from '../../domain/session'
import { resolveItem, type Suggestion, suggestionsFor } from '../../domain/suggestions'
import { useI18n } from '../../i18n'
import { categoryEmoji, type GroceryItem, isValidEmail, normalizeEmail, type ShoppingList } from '../../model'
import {
  Avatar, CategoryHeader, Dialog, EmptyState, IconButton, ItemThumb, Menu, QtyStepper, TopBar, useFolded, useSnackbar,
} from '../components/common'
import { Icon } from '../components/icons'
import { Loading, NewListSheet } from './Home'
import { ItemEditorSheet } from './ItemEditor'
import { StartTripDialog, tripPath } from './StartTrip'

export function ListEditorScreen() {
  const { listId = '' } = useParams()
  const { t, plural, lang } = useI18n()
  const { repo, user } = useApp()
  const nav = useNavigate()
  const snack = useSnackbar()
  const list = useList(listId)
  const items = useItems(listId) ?? []
  const frequent = useFrequent() ?? []
  const active = useSession(list?.activeSessionId ? { listId, sessionId: list.activeSessionId } : null)
  const activeSession = active && active.state !== 'FINISHED' ? active : null

  const [input, setInput] = useState('')
  const [editing, setEditing] = useState<GroceryItem | null>(null)
  const [dialog, setDialog] = useState<'share' | 'start' | 'rename' | 'delete' | null>(null)
  const isOwner = list?.ownerId === user.uid

  const groups = useMemo(() => groupForEditing(items.filter(i => !i.noNeed)), [items])
  const notNeeded = useMemo(
    () => items.filter(i => i.noNeed).sort((a, b) => a.name.localeCompare(b.name, lang)),
    [items, lang],
  )
  const needed = items.length - notNeeded.length
  const settings = useSettings()
  const [showNotNeeded, setShowNotNeeded] = useState(true)
  const [folded, toggleFold] = useFolded(`list.${listId}`)
  const suggestions = useMemo(() => suggestionsFor(input, frequent, items, lang === 'he'), [input, frequent, items, lang])

  // Make sure invited members show up by name for everyone.
  const registered = useRef(false)
  useEffect(() => {
    if (list && !registered.current) { registered.current = true; void repo.registerMyName(list).catch(() => {}) }
  }, [list, repo])

  // The list was deleted or we were removed from it.
  useEffect(() => { if (list === null) nav('/', { replace: true }) }, [list, nav])

  const announce = (r: AddResult) => {
    if (!r.names.length) return
    if (r.merged.length && r.merged.length === r.names.length) snack(`${t('amount_updated')}: ${r.merged.join(', ')}`)
    else snack(`${t('added_items')}: ${r.names.join(', ')}`)
  }

  const submit = async () => {
    const entries = QuickAdd.parseAll(input)
    if (!entries.length) return
    setInput('')
    announce(await repo.addOrMerge(listId, items, entries.map(e => resolveItem(e, frequent))))
  }

  /** Adds a tapped suggestion, honoring an amount typed before it ("3 ban" + Bananas -> 3 bananas). */
  const addSuggestion = async (s: Suggestion) => {
    const segments = QuickAdd.split(input)
    const parsed = QuickAdd.parseOne(segments.at(-1) || s.name)
    const extra = segments.slice(0, -1).map(seg => resolveItem(QuickAdd.parseOne(seg), frequent))
    setInput('')
    announce(await repo.addOrMerge(listId, items, [...extra, resolveItem(parsed, frequent, s)]))
  }

  const toggleNoNeed = (item: GroceryItem) => {
    navigator.vibrate?.(12)
    void repo.setNoNeed(listId, item.id, !item.noNeed)
    if (!item.noNeed) snack(t('marked_no_need', item.name), { label: t('undo'), run: () => void repo.setNoNeed(listId, item.id, false) })
  }

  const changeQty = (item: GroceryItem, dir: number) => {
    const q = Math.round((item.quantity + dir * stepFor(item.unit)) * 1000) / 1000
    if (q > 0) void repo.updateItem(listId, { ...item, quantity: q })
  }

  const deleteItem = (item: GroceryItem) => {
    setEditing(null)
    void repo.deleteItem(listId, item.id)
    snack(`${t('item_deleted')}: ${item.name}`, { label: t('undo'), run: () => void repo.addItem(listId, { ...item, id: '' }) })
  }

  if (!list) return <div className="screen"><TopBar title="" back /><Loading /></div>

  return (
    <div className="screen">
      <TopBar
        back
        title={`${list.emoji} ${list.name}`}
        subtitle={plural('items_count', items.length) + (items.length > needed ? ` · ${plural('no_need_count', items.length - needed)}` : '')}
        actions={<>
          <IconButton icon="personAdd" label={t('share')} onClick={() => setDialog('share')} testId="share_button" />
          <Menu testId="list_menu" items={[
            { icon: 'history', label: t('history'), onClick: () => nav(`/list/${listId}/history`), testId: 'menu_history' },
            { icon: 'tag', label: t('compare_prices'), onClick: () => nav(`/list/${listId}/prices`) },
            { icon: 'edit', label: t('rename_list'), onClick: () => setDialog('rename'), testId: 'menu_rename' },
            { icon: 'copy', label: t('duplicate_list'), testId: 'menu_duplicate', onClick: async () => {
              nav(`/list/${await repo.duplicateList(listId, t('list_copy_name', list.name), list.emoji)}`, { replace: true })
            } },
            { icon: 'store', label: t('manage_stores'), onClick: () => nav('/stores') },
            { icon: 'delete', label: isOwner ? t('delete_list') : t('leave_list'), onClick: () => setDialog('delete'), testId: 'delete_list', danger: true },
          ]} />
        </>}
      />

      <div className="content">
        {activeSession && (
          <button className="banner" onClick={() => nav(tripPath(listId, activeSession.id))} data-testid="session_banner">
            <span style={{ fontSize: 26 }}>🛍️</span>
            <span>
              <div style={{ fontWeight: 600 }}>{t('session_in_progress_by', activeSession.startedByName)}</div>
              <div className="small">{t('tap_to_follow')}</div>
            </span>
          </button>
        )}
        {items.length === 0 && <EmptyState emoji="📝" title={t('empty_list_title')} body={t('empty_list_body')} />}
        {items.length > 0 && !settings.swipeTipSeen && (
          <div className="tip-card" data-testid="swipe_tip">
            <span style={{ fontSize: 22 }}>👆</span>
            <span className="grow">{t('swipe_hint')}</span>
            <button className="btn text" onClick={() => updateSettings({ swipeTipSeen: true })}>{t('got_it')}</button>
          </div>
        )}
        {needed > 0 && (
          <button className="price-cta" onClick={() => nav(`/list/${listId}/prices`)} data-testid="compare_prices">
            <span style={{ fontSize: 24 }}>💰</span>
            <span className="grow">
              <div style={{ fontWeight: 600 }}>{t('compare_prices')}</div>
              <div className="small">{t('compare_prices_sub')}</div>
            </span>
            <Icon name="chevron" className="chev" />
          </button>
        )}
        {items.length > 0 && needed === 0 && (
          <EmptyState emoji="✨" title={t('all_not_needed_title')} body={t('all_not_needed_body')} />
        )}
        {groups.map(g => (
          <section key={g.category}>
            <CategoryHeader category={g.category} count={g.items.length} folded={folded.has(g.category)} onToggle={() => toggleFold(g.category)} />
            {!folded.has(g.category) && g.items.map(item => (
              <SwipeNeedRow key={item.id} noNeed={false} onToggle={() => toggleNoNeed(item)}>
                <EditorItemRow item={item} onClick={() => setEditing(item)} onMinus={() => changeQty(item, -1)} onPlus={() => changeQty(item, 1)} />
              </SwipeNeedRow>
            ))}
          </section>
        ))}
        {notNeeded.length > 0 && (
          <section data-testid="not_needed_section">
            <button className="collapse-header" onClick={() => setShowNotNeeded(v => !v)} aria-expanded={showNotNeeded}>
              <span>💤 {t('no_need_section')} · {notNeeded.length}</span>
              <Icon name="expand" className={showNotNeeded ? 'rot' : ''} />
            </button>
            {showNotNeeded && notNeeded.map(item => (
              <SwipeNeedRow key={item.id} noNeed onToggle={() => toggleNoNeed(item)}>
                <div className="row compact dim-soft" role="button" tabIndex={0} onClick={() => setEditing(item)}
                  onKeyDown={e => e.key === 'Enter' && setEditing(item)} data-testid={`item_${item.name}`} data-no-need="true">
                  <ItemThumb picture={item.picture} category={item.category} size={40} dim name={item.name} />
                  <div className="grow"><div className="name">{item.name}</div></div>
                  <button className="need-btn" onClick={e => { e.stopPropagation(); toggleNoNeed(item) }} data-testid={`need_${item.name}`}>
                    <Icon name="add" />{t('need')}
                  </button>
                </div>
              </SwipeNeedRow>
            ))}
          </section>
        )}
      </div>

      <div className="bottom-bar">
        {!input.trim() && needed > 0 && !activeSession && (
          <button className="btn block" onClick={() => setDialog('start')} data-testid="start_shopping">
            <Icon name="cart" />{t('start_shopping_n', needed)}
          </button>
        )}
        <QuickAddBar input={input} setInput={setInput} suggestions={suggestions} onSubmit={submit} onSuggestion={addSuggestion} onPasteMessage={text => nav('/add', { state: { text, listId } })} autoFocus={list.itemCount === 0 && items.length === 0} />
      </div>

      {editing && (
        <ItemEditorSheet
          initial={editing}
          onClose={() => setEditing(null)}
          onSave={it => { void repo.updateItem(listId, it); setEditing(null) }}
          onDelete={deleteItem}
        />
      )}
      {dialog === 'share' && <ShareDialog list={list} myEmail={normalizeEmail(user.email)} isOwner={isOwner} onClose={() => setDialog(null)} />}
      {dialog === 'start' && <StartTripDialog initialListIds={[listId]} onClose={() => setDialog(null)} />}
      {dialog === 'rename' && (
        <NewListSheet title={t('rename_list')} initialName={list.name} initialEmoji={list.emoji} onClose={() => setDialog(null)}
          onCreate={(n, e) => { void repo.renameList(listId, n, e); setDialog(null) }} />
      )}
      {dialog === 'delete' && (
        <Dialog
          title={isOwner ? t('delete_list') : t('leave_list')}
          onClose={() => setDialog(null)}
          actions={<>
            <button className="btn text" onClick={() => setDialog(null)}>{t('cancel')}</button>
            <button className="btn text danger" data-testid="confirm_delete" onClick={async () => {
              setDialog(null)
              await (isOwner ? repo.deleteList(listId) : repo.leaveList(listId))
              nav('/', { replace: true })
            }}>{isOwner ? t('delete') : t('leave')}</button>
          </>}
        >
          <p className="muted">{isOwner ? t('delete_list_confirm') : t('leave_list_confirm')}</p>
        </Dialog>
      )}
    </div>
  )
}

/** How far, as a share of the row's width, the finger must drag before a swipe counts. */
const SWIPE_FRACTION = 0.4

/**
 * Swipe right-to-left to mark an item "no need"; on a "no need" item, swipe left-to-right to need it
 * again. Directions are physical (the same in English and Hebrew). Only the direction that makes sense
 * for the item's state moves, and it needs a real drag: a short flick snaps back.
 */
export function SwipeNeedRow({ noNeed, onToggle, children }: { noNeed: boolean; onToggle: () => void; children: ReactNode }) {
  const { t } = useI18n()
  const [dx, setDx] = useState(0)
  const [dragging, setDragging] = useState(false)
  const start = useRef<{ x: number; y: number; w: number; id: number; horizontal: boolean | null } | null>(null)
  const moved = useRef(false)
  const allowed = (d: number) => (noNeed ? Math.max(0, d) : Math.min(0, d))

  return (
    <div className="swipe" data-testid={noNeed ? 'swipe_need' : 'swipe_no_need'}>
      {dx !== 0 && (
        <div className={`swipe-bg${noNeed ? ' need' : ''}`} style={{ justifyContent: noNeed ? 'flex-start' : 'flex-end', direction: 'ltr' }}>
          <Icon name={noNeed ? 'addCart' : 'removeCart'} />
          <span>{noNeed ? t('need_again') : t('no_need')}</span>
        </div>
      )}
      <div
        className={dragging ? 'swipe-inner dragging' : 'swipe-inner'}
        style={{ transform: `translateX(${dx}px)`, transition: dragging ? 'none' : 'transform .2s ease', position: 'relative', touchAction: 'pan-y' }}
        onPointerDown={e => {
          if (e.button !== 0) return
          start.current = { x: e.clientX, y: e.clientY, w: e.currentTarget.offsetWidth, id: e.pointerId, horizontal: null }
          moved.current = false
        }}
        onPointerMove={e => {
          const s = start.current
          if (!s || s.id !== e.pointerId) return
          const ddx = e.clientX - s.x
          const ddy = e.clientY - s.y
          if (s.horizontal === null && (Math.abs(ddx) > 8 || Math.abs(ddy) > 8)) {
            s.horizontal = Math.abs(ddx) > Math.abs(ddy)
            if (s.horizontal) { e.currentTarget.setPointerCapture(e.pointerId); setDragging(true) }
          }
          if (s.horizontal) { moved.current = true; setDx(allowed(ddx)) }
        }}
        onPointerUp={e => {
          const s = start.current
          start.current = null
          setDragging(false)
          if (s?.horizontal && Math.abs(allowed(e.clientX - s.x)) >= s.w * SWIPE_FRACTION) onToggle()
          setDx(0)
        }}
        onPointerCancel={() => { start.current = null; setDragging(false); setDx(0) }}
        onClickCapture={e => { if (moved.current) { e.stopPropagation(); e.preventDefault(); moved.current = false } }}
      >
        {children}
      </div>
    </div>
  )
}

function EditorItemRow({ item, onClick, onMinus, onPlus }: { item: GroceryItem; onClick: () => void; onMinus: () => void; onPlus: () => void }) {
  const { t } = useI18n()
  return (
    <div className={`row${item.noNeed ? ' dim' : ''}`} role="button" tabIndex={0} onClick={onClick} onKeyDown={e => e.key === 'Enter' && onClick()}
      data-testid={`item_${item.name}`} data-no-need={item.noNeed} style={{ cursor: 'pointer' }}>
      <ItemThumb picture={item.picture} category={item.category} name={item.name} />
      <div className="grow">
        <div className="name">{item.name}</div>
        {item.note.trim() && <div className="note-preview" data-testid={`note_${item.name}`}>📝 {item.note.trim().split('\n')[0]}</div>}
        {item.noNeed ? <div className="muted small">{t('no_need')}</div>
          : item.addedBy && !item.note.trim() ? <div className="muted small">{t('added_by', item.addedBy)}</div> : null}
      </div>
      <QtyStepper quantity={item.quantity} unit={item.unit} onMinus={onMinus} onPlus={onPlus} testPrefix={`${item.name}_`} />
    </div>
  )
}

function QuickAddBar({ input, setInput, suggestions, onSubmit, onSuggestion, onPasteMessage, autoFocus }: {
  onPasteMessage: (text: string) => void
  input: string; setInput: (s: string) => void; suggestions: Suggestion[]; onSubmit: () => void; onSuggestion: (s: Suggestion) => void; autoFocus: boolean
}) {
  const { t } = useI18n()
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(140, el.scrollHeight + 2)}px`
  }, [input])
  return (
    <>
      {suggestions.length > 0 && (
        <div className="suggestions" data-testid="suggestions">
          {suggestions.map(s => (
            <button key={s.name} className={`chip${s.fromHistory ? ' history' : ''}${s.inList ? ' in-list' : ''}`} onClick={() => onSuggestion(s)} data-testid={`suggestion_${s.name}`}>
              {categoryEmoji(s.category)} {s.name}
            </button>
          ))}
        </div>
      )}
      <form className="quick-add" onSubmit={e => { e.preventDefault(); onSubmit() }}>
        <textarea
          ref={ref} className="input" rows={1} value={input} autoFocus={autoFocus} placeholder={t('quick_add_hint')}
          onChange={e => setInput(e.target.value)} data-testid="quick_add_input" enterKeyHint="send"
          onPaste={e => {
            // Something longer than one item: show what was understood before adding it.
            const text = e.clipboardData.getData('text').trim()
            if (!input.trim() && (/\n/.test(text) || text.length > 40)) { e.preventDefault(); onPasteMessage(text) }
          }}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onSubmit() } }}
        />
        <button className="send flip" type="submit" disabled={!input.trim()} aria-label={t('add')} data-testid="quick_add_button"><Icon name={input.trim() ? 'send' : 'add'} /></button>
      </form>
    </>
  )
}

function ShareDialog({ list, myEmail, isOwner, onClose }: { list: ShoppingList; myEmail: string; isOwner: boolean; onClose: () => void }) {
  const { t } = useI18n()
  const { repo } = useApp()
  const [email, setEmail] = useState('')
  const [invalid, setInvalid] = useState(false)
  const appUrl = location.origin + location.pathname
  const inviteText = t('invite_text', list.name, appUrl)
  const add = () => {
    if (!isValidEmail(email)) { setInvalid(true); return }
    void repo.shareList(list.id, email)
    setEmail('')
    setInvalid(false)
  }
  const invite = async () => {
    if (navigator.share) { await navigator.share({ title: t('share_list'), text: inviteText }).catch(() => {}) }
    else location.href = `mailto:?subject=${encodeURIComponent(t('app_name'))}&body=${encodeURIComponent(inviteText)}`
  }
  return (
    <Dialog title={t('share_list')} onClose={onClose} testId="share_dialog" actions={<>
      <button className="btn text" onClick={invite}>{t('send_invite')}</button>
      <button className="btn" onClick={onClose}>{t('done')}</button>
    </>}>
      <p className="muted" style={{ marginTop: 0 }}>{t('share_explain')}</p>
      <div className="option-list">
        {list.memberEmails.map(e => (
          <div key={e} className="row-flex" style={{ padding: '6px 0' }} data-testid={`member_${e}`}>
            <Avatar name={list.memberNames[e] ?? e} size={36} />
            <div style={{ flex: 1, minWidth: 0, marginInlineStart: 8 }}>
              <div style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{list.memberNames[e] ?? e}</div>
              <div className="muted small" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {e === list.ownerEmail ? t('owner') : list.memberNames[e] ? e : `${t('invited')} · ${e}`}
              </div>
            </div>
            {isOwner && e !== myEmail && <IconButton icon="close" label={t('remove')} onClick={() => void repo.unshareList(list.id, e)} testId={`remove_member_${e}`} />}
          </div>
        ))}
      </div>
      <form className="row-flex" style={{ marginTop: 12 }} onSubmit={e => { e.preventDefault(); add() }}>
        <input className="input" type="email" value={email} onChange={e => { setEmail(e.target.value); setInvalid(false) }} placeholder={t('invite_by_email')} data-testid="share_email" />
        <IconButton icon="add" label={t('add')} onClick={add} testId="share_add" />
      </form>
      {invalid && <div className="error-text">{t('invalid_email')}</div>}
    </Dialog>
  )
}
