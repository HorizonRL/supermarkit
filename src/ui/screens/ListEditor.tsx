import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useApp, useFrequent, useItems, useList, useSession, useWide } from '../../data/hooks'
import { updateSettings, useSettings } from '../../data/settings'
import type { AddResult } from '../../data/repo'
import { QuickAdd } from '../../domain/quickAdd'
import { groupForEditing, stepFor } from '../../domain/session'
import { resolveItem, type Suggestion, suggestionsFor } from '../../domain/suggestions'
import { useI18n } from '../../i18n'
import { type GroceryItem, isValidEmail, normalizeEmail, type ShoppingList } from '../../model'
import { useSlashKey } from '../components/useSlashKey'
import {
  Amount, Avatar, CategoryHeader, Dialog, EmptyState, IconButton, ItemThumb, Menu, TopBar, useFolded, useSnackbar,
} from '../components/common'
import { Icon } from '../components/icons'
import { Loading, NewListSheet } from './Home'
import { ItemEditorSheet } from './ItemEditor'
import { tripPath, useStartTrip } from './StartTrip'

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
  const [dialog, setDialog] = useState<'share' | 'rename' | 'delete' | null>(null)
  const { start, starting } = useStartTrip()
  const isOwner = list?.ownerId === user.uid
  const wide = useWide()
  /** Unsaved changes in the side panel; saved when another item is opened. */
  const draft = useRef<GroceryItem | null>(null)
  // The panel shows the item as it is now, and goes away if someone deletes it.
  const current = editing && (wide ? items.find(i => i.id === editing.id) ?? null : editing)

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
  const opened = list?.id
  useEffect(() => { if (opened) updateSettings({ lastListId: opened }) }, [opened])
  useEffect(() => {
    if (list && !registered.current) { registered.current = true; void repo.registerMyName(list).catch(() => {}) }
  }, [list, repo])

  // The list was deleted or we were removed from it.
  useEffect(() => { if (list === null) nav('/', { replace: true }) }, [list, nav])

  // Light up what was just added, in its place on the list. The words are for screen readers.
  const [fresh, setFresh] = useState<string[]>([])
  const [said, setSaid] = useState('')
  useEffect(() => {
    if (!fresh.length) return
    const show = setTimeout(() => {
      const row = document.querySelector('.row.fresh')
      if (row) row.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
      else snack(said) // It landed in a folded section.
    }, 80)
    const done = setTimeout(() => setFresh([]), 2000)
    return () => { clearTimeout(show); clearTimeout(done) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fresh])
  const announce = (r: AddResult) => {
    if (!r.names.length) return
    setFresh([...r.names, ...r.merged])
    setSaid(r.merged.length === r.names.length ? `${t('amount_updated')}: ${r.merged.join(', ')}` : `${t('added_items')}: ${r.names.join(', ')}`)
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

  const edit = (item: GroceryItem) => {
    if (draft.current && draft.current.id !== item.id && items.some(i => i.id === draft.current!.id)) void repo.updateItem(listId, draft.current)
    draft.current = null
    setEditing(item)
  }

  // A message copied from a chat can be pasted anywhere on the page.
  useEffect(() => {
    if (!wide) return
    const paste = (e: ClipboardEvent) => {
      const text = e.clipboardData?.getData('text').trim()
      if (!text || (e.target as HTMLElement).closest?.('input, textarea, [role=dialog]')) return
      e.preventDefault()
      nav('/add', { state: { text, listId } })
    }
    addEventListener('paste', paste)
    return () => removeEventListener('paste', paste)
  }, [wide, nav, listId])

  const deleteItem = (item: GroceryItem) => {
    setEditing(null)
    void repo.deleteItem(listId, item.id)
    snack(`${t('item_deleted')}: ${item.name}`, { label: t('undo'), run: () => void repo.addItem(listId, { ...item, id: '' }) })
  }

  if (!list) return <div className="screen"><TopBar title="" back /><Loading /></div>

  const addBar = (
    <QuickAddBar
      wide={wide}
      shop={!wide && needed > 0 && !activeSession && (
        <button type="button" className="btn" disabled={!!starting} onClick={() => void start(listId)} aria-label={t('start_shopping_n', needed)} data-testid="start_shopping">
          <Icon name="cart" />{starting ? t('starting') : t('shop')}
        </button>
      )}
      input={input} setInput={setInput} suggestions={suggestions} onSubmit={submit} onSuggestion={addSuggestion} onPasteMessage={text => nav('/add', { state: { text, listId } })} autoFocus={wide || list.itemCount === 0 && items.length === 0} />
  )
  const aisles = <>
    {groups.map(g => (
      <section key={g.category} className="aisle">
        <CategoryHeader category={g.category} count={g.items.length} folded={folded.has(g.category)} onToggle={() => toggleFold(g.category)} />
        {!folded.has(g.category) && <div className="panel">{g.items.map(item => (
          <SwipeNeedRow key={item.id} noNeed={false} onToggle={() => toggleNoNeed(item)}>
            <EditorItemRow item={item} fresh={fresh.includes(item.name)} by={list.memberEmails.length > 1 && item.addedBy !== user.displayName ? item.addedBy : ''}
              current={wide && current?.id === item.id} onNoNeed={wide ? () => toggleNoNeed(item) : undefined} onClick={() => edit(item)} onMinus={() => changeQty(item, -1)} onPlus={() => changeQty(item, 1)} />
          </SwipeNeedRow>
        ))}</div>}
      </section>
    ))}
  </>
  const notNeededSection = notNeeded.length > 0 && (
      <section data-testid="not_needed_section">
        <button className="collapse-header" onClick={() => setShowNotNeeded(v => !v)} aria-expanded={showNotNeeded}>
          <span>{t('no_need_section')} ({notNeeded.length})</span>
          <Icon name="expand" className={showNotNeeded ? 'rot' : ''} />
        </button>
        {showNotNeeded && <div className="panel">{notNeeded.map(item => (
          <SwipeNeedRow key={item.id} noNeed onToggle={() => toggleNoNeed(item)}>
            <div className="row off" role="button" tabIndex={0} onClick={() => edit(item)}
              onKeyDown={e => e.key === 'Enter' && edit(item)} data-testid={`item_${item.name}`} data-no-need="true">
              {item.picture && <ItemThumb picture={item.picture} category={item.category} size={40} dim name={item.name} />}
              <div className="grow"><div className="name">{item.name}</div></div>
              <button className="btn tonal" onClick={e => { e.stopPropagation(); toggleNoNeed(item) }} data-testid={`need_${item.name}`}>
                <Icon name="add" />{t('need')}
              </button>
            </div>
          </SwipeNeedRow>
        ))}</div>}
      </section>
    )

  return (
    <div className="screen">
      <TopBar
        back={!wide}
        title={`${list.emoji} ${list.name}`}
        subtitle={items.length ? plural('needed_n', needed) + (items.length > needed ? `, ${plural('no_need_count', items.length - needed)}` : '') : undefined}
        actions={<>
          {wide ? <>
            {needed > 0 && !activeSession && (
              <button className="btn text" title={t('go_shopping')} disabled={!!starting} onClick={() => void start(listId)} data-testid="start_shopping"><Icon name="cart" /><span className="lbl">{starting ? t('starting') : t('go_shopping')}</span></button>
            )}
            <button className="btn text" title={t('compare_prices')} onClick={() => nav(`/list/${listId}/prices`)} data-testid="compare_prices"><Icon name="tag" /><span className="lbl">{t('compare_prices')}</span></button>
            <button className="btn text" title={t('history')} onClick={() => nav(`/list/${listId}/history`)} data-testid="menu_history"><Icon name="history" /><span className="lbl">{t('history')}</span></button>
            <button className="btn outline" onClick={() => setDialog('share')} data-testid="share_button">
              {list.memberEmails.length > 1
                ? <span className="avatars">{list.memberEmails.slice(0, 4).map(e => <Avatar key={e} name={list.memberNames[e] ?? e} size={26} />)}</span>
                : <Icon name="personAdd" />}
              {t('share')}
            </button>
          </> : <IconButton icon="personAdd" label={t('share')} onClick={() => setDialog('share')} testId="share_button" />}
          <Menu testId="list_menu" items={[
            !wide && { icon: 'history', label: t('history'), onClick: () => nav(`/list/${listId}/history`), testId: 'menu_history' },
            !wide && { icon: 'tag', label: t('compare_prices'), onClick: () => nav(`/list/${listId}/prices`), testId: 'compare_prices' },
            { icon: 'edit', label: t('rename_list'), onClick: () => setDialog('rename'), testId: 'menu_rename' },
            { icon: 'copy', label: t('duplicate_list'), testId: 'menu_duplicate', onClick: async () => {
              nav(`/list/${await repo.duplicateList(listId, t('list_copy_name', list.name), list.emoji)}`, { replace: true })
            } },
            !wide && { icon: 'store', label: t('manage_stores'), onClick: () => nav('/stores') },
            { icon: 'delete', label: isOwner ? t('delete_list') : t('leave_list'), onClick: () => setDialog('delete'), testId: 'delete_list', danger: true },
          ]} />
        </>}
      />

      <div className="content">
        <div className="sr-only" role="status">{said}</div>
        {activeSession && (
          <button className="banner" onClick={() => nav(tripPath(listId, activeSession.id))} data-testid="session_banner">
            <Icon name="cart" />
            <span className="grow">
              <div style={{ fontWeight: 600 }}>{t('session_in_progress_by', activeSession.startedByName)}</div>
              <div className="small">{t('tap_to_follow')}</div>
            </span>
            <Icon name="chevron" className="chev" />
          </button>
        )}
        {items.length === 0 && <EmptyState icon="edit" title={t('empty_list_title')} body={t('empty_list_body')} />}
        {items.length > 0 && !wide && !settings.swipeTipSeen && (
          <div className="tip-card" data-testid="swipe_tip">
            <span className="grow">{t('swipe_hint')}</span>
            <button className="btn text" onClick={() => updateSettings({ swipeTipSeen: true })}>{t('got_it')}</button>
          </div>
        )}
        {items.length > 0 && needed === 0 && (
          <EmptyState icon="check" title={t('all_not_needed_title')} body={t('all_not_needed_body')} />
        )}
        {wide ? (
          <div className="cols">
            <div className="lead">
              <div className="add-top">{addBar}</div>
              <div className="aisles">{aisles}</div>
            </div>
            <aside className="side">
              {current
                ? <ItemEditorSheet key={current.id} docked initial={current} onDraft={d => { draft.current = d }}
                    onClose={() => { draft.current = null; setEditing(null) }}
                    onSave={it => { draft.current = null; void repo.updateItem(listId, it); setEditing(null) }} onDelete={deleteItem} />
                : <>
                    {notNeededSection}
                    <div className="side-tips muted small">
                      {!notNeeded.length && <p>{t('side_no_need')}</p>}
                      <p>{t('side_paste')}</p>
                    </div>
                  </>}
            </aside>
          </div>
        ) : <>{aisles}{notNeededSection}</>}
      </div>

      {!wide && <div className="bottom-bar">{addBar}</div>}

      {editing && !wide && (
        <ItemEditorSheet
          initial={editing}
          onClose={() => setEditing(null)}
          onSave={it => { void repo.updateItem(listId, it); setEditing(null) }}
          onDelete={deleteItem}
        />
      )}
      {dialog === 'share' && <ShareDialog list={list} myEmail={normalizeEmail(user.email)} isOwner={isOwner} onClose={() => setDialog(null)} />}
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
            <button className="btn destroy" data-testid="confirm_delete" onClick={async () => {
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
  const wide = useWide()
  const [dx, setDx] = useState(0)
  const [dragging, setDragging] = useState(false)
  const start = useRef<{ x: number; y: number; w: number; id: number; horizontal: boolean | null } | null>(null)
  const moved = useRef(false)
  // With a mouse there are buttons for this; dragging would only get in the way.
  if (wide) return <div>{children}</div>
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

function EditorItemRow({ item, fresh, by, current, onNoNeed, onClick, onMinus, onPlus }: { item: GroceryItem; /** Just added. */ fresh: boolean; /** Who added it, when it wasn't me. */ by: string; /** Open in the side panel. */ current?: boolean; /** Adds a button for it, shown on hover. */ onNoNeed?: () => void; onClick: () => void; onMinus: () => void; onPlus: () => void }) {
  const { t } = useI18n()
  return (
    <div className={`row${current ? ' current' : ''}${fresh ? ' fresh' : ''}`} role="button" tabIndex={0} onClick={onClick} onKeyDown={e => e.key === 'Enter' && e.target === e.currentTarget && onClick()}
      data-testid={`item_${item.name}`} data-no-need={item.noNeed} style={{ cursor: 'pointer' }}>
      {item.picture && <ItemThumb picture={item.picture} category={item.category} size={42} name={item.name} />}
      <div className="grow">
        <div className="name">{item.name}</div>
        {item.note.trim() && <div className="note-preview" data-testid={`note_${item.name}`}>{item.note.trim().split('\n')[0]}</div>}
      </div>
      {by && <span title={t('added_by', by)}><Avatar name={by} size={24} /></span>}
      {onNoNeed && <span className="on-hover" onClick={e => e.stopPropagation()}><IconButton icon="removeCart" label={t('no_need')} onClick={onNoNeed} testId={`no_need_${item.name}`} /></span>}
      <Amount quantity={item.quantity} unit={item.unit} onMinus={onMinus} onPlus={onPlus} testPrefix={`${item.name}_`} />
    </div>
  )
}

function QuickAddBar({ wide, shop, input, setInput, suggestions, onSubmit, onSuggestion, onPasteMessage, autoFocus }: {
  wide: boolean
  /** The button to start shopping; it takes the place of "add" until something is typed. */
  shop: ReactNode
  onPasteMessage: (text: string) => void
  input: string; setInput: (s: string) => void; suggestions: Suggestion[]; onSubmit: () => void; onSuggestion: (s: Suggestion) => void; autoFocus: boolean
}) {
  const { t } = useI18n()
  const ref = useRef<HTMLTextAreaElement>(null)
  /** The suggestion picked with the arrow keys, if any. */
  const [at, setAt] = useState(-1)
  useEffect(() => setAt(-1), [input])
  useSlashKey(ref)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(140, el.scrollHeight + 2)}px`
  }, [input])
  const chips = suggestions.length > 0 && (
        <div className="suggestions" data-testid="suggestions">
          {suggestions.map((s, i) => (
            <button key={s.name} className={`chip${s.inList ? ' in-list' : ''}${i === at ? ' on' : ''}`} data-aisle={s.category} onClick={() => onSuggestion(s)} data-testid={`suggestion_${s.name}`}>
              <span className="dot" />{s.name}
            </button>
          ))}
        </div>
      )
  return (
    <>
      {!wide && chips}
      <form className="quick-add" onSubmit={e => { e.preventDefault(); onSubmit() }}>
        <textarea
          ref={ref} className="input" rows={1} value={input} autoFocus={autoFocus} placeholder={t(wide ? 'quick_add_hint_wide' : 'quick_add_hint')}
          onChange={e => setInput(e.target.value)} data-testid="quick_add_input" enterKeyHint="send"
          onPaste={e => {
            // Something longer than one item: show what was understood before adding it.
            const text = e.clipboardData.getData('text').trim()
            if (!input.trim() && (/\n/.test(text) || text.length > 40)) { e.preventDefault(); onPasteMessage(text) }
          }}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              if (suggestions[at]) onSuggestion(suggestions[at])
              else onSubmit()
              setAt(-1)
            } else if (wide && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && suggestions.length) {
              e.preventDefault()
              const n = suggestions.length + 1
              setAt(i => ((i + 1 + (e.key === 'ArrowDown' ? 1 : n - 1)) % n) - 1)
            }
          }}
        />
        {wide ? <button className="btn" type="submit" disabled={!input.trim()} data-testid="quick_add_button">{t('add')}</button> : (!input.trim() && shop) || (
          <button className="send" type="submit" disabled={!input.trim()} aria-label={t('add')} data-testid="quick_add_button"><Icon name="add" /></button>
        )}
      </form>
      {wide && chips}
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
  /** Who was just added, to go on to sending them the link. */
  const [added, setAdded] = useState<string | null>(null)
  const add = () => {
    if (!isValidEmail(email)) { setInvalid(true); return false }
    void repo.shareList(list.id, email)
    setAdded(normalizeEmail(email))
    setEmail('')
    setInvalid(false)
    return true
  }
  const invite = async () => {
    if (navigator.share) { await navigator.share({ title: t('share_list'), text: inviteText }).catch(() => {}) }
    else location.href = `mailto:?subject=${encodeURIComponent(t('app_name'))}&body=${encodeURIComponent(inviteText)}`
  }
  return (
    <Dialog title={t('share_list')} onClose={onClose} testId="share_dialog" actions={<>
      <button className={`btn${added ? ' text' : ''}`} onClick={() => { if (!email.trim() || add()) onClose() }} data-testid="share_done">{t('done')}</button>
      {(added || list.memberEmails.length > 1) && <button className={`btn${added ? '' : ' tonal'}`} onClick={invite} data-testid="send_invite">{t('send_invite')}</button>}
    </>}>
      <p className="muted" style={{ marginTop: 0 }}>{t('share_explain')}</p>
      <div className="option-list">
        {list.memberEmails.map(e => (
          <div key={e} className="row-flex" style={{ padding: '6px 0' }} data-testid={`member_${e}`}>
            <Avatar name={list.memberNames[e] ?? e} size={36} />
            <div style={{ flex: 1, minWidth: 0, marginInlineStart: 8 }}>
              <div style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{list.memberNames[e] ?? e}</div>
              <div className="muted small" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {e === list.ownerEmail ? t('owner') : list.memberNames[e] ? e : t('invited')}
              </div>
            </div>
            {isOwner && e !== myEmail && <IconButton icon="close" label={t('remove')} onClick={() => void repo.unshareList(list.id, e)} testId={`remove_member_${e}`} />}
          </div>
        ))}
      </div>
      <form className="row-flex" style={{ marginTop: 12 }} onSubmit={e => { e.preventDefault(); add() }}>
        <input className="input" type="email" autoComplete="off" spellCheck={false} aria-label={t('invite_by_email')} value={email} onChange={e => { setEmail(e.target.value); setInvalid(false) }} placeholder={t('invite_by_email')} data-testid="share_email" />
        <button className="btn tonal" type="submit" disabled={!email.trim()} data-testid="share_add">{t('add')}</button>
      </form>
      {invalid && <div className="error-text" role="alert">{t('invalid_email')}</div>}
      {added && <p className="added-note" role="status" data-testid="invite_next">{t('invite_next', added)}</p>}
    </Dialog>
  )
}
