import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useApp, useFrequent, useItems, useListNames, useLists, useWide } from '../../data/hooks'
import { bestList } from '../../data/launch'
import { clearSharedText, sharedText } from '../../data/sharedText'
import { parseMessage } from '../../domain/message'
import { maxAmount } from '../../domain/quickAdd'
import { formatQuantity } from '../../domain/session'
import { resolveItem } from '../../domain/suggestions'
import { useI18n } from '../../i18n'
import type { ShoppingList } from '../../model'
import { TopBar, useDraft, useSnackbar } from '../components/common'
import { Icon } from '../components/icons'
import { Loading } from './Home'

const NEW = 'new'
const NO_LISTS: ShoppingList[] = []

/** Write or paste a request in plain words ("היי תקנה חלב ולחם") and get it as list items, in one tap. */
export function QuickListScreen() {
  const { t, plural, unit } = useI18n()
  const { repo } = useApp()
  const nav = useNavigate()
  const snack = useSnackbar()
  const wide = useWide()
  const lists = useLists()
  const frequent = useFrequent()
  const preset = useLocation().state as { text?: string; listId?: string } | null

  const [text, setText] = useDraft('message', preset?.text ?? sharedText())
  const names = useListNames(lists ?? NO_LISTS)
  const [picked, setPicked] = useState<string | null>(preset?.listId ?? null)
  /** Entries whose on/off was changed by hand, by name. */
  const [flipped, setFlipped] = useState<Set<string>>(new Set())
  /** Corrections typed over what was understood, by the name it was understood as. */
  const [edits, setEdits] = useState<Record<string, { name?: string; amount?: string }>>({})
  const [busy, setBusy] = useState(false)
  useEffect(clearSharedText, [])

  const target = picked ?? (lists && (bestList(lists)?.id ?? NEW))
  const current = useItems(target && target !== NEW ? target : null)
  const entries = useMemo(
    () => parseMessage(text, (frequent ?? []).map(f => f.name)).map(e => {
      const { name = e.name, amount } = edits[e.name] ?? {}
      const quantity = amount == null ? e.quantity : Number(amount.replace(',', '.'))
      const item = { ...resolveItem({ ...e, name: name.trim() }, frequent ?? []), note: e.note }
      if (quantity != null) item.quantity = quantity
      const ok = !!name.trim() && item.quantity > 0 && item.quantity <= maxAmount(item.unit)
      return { ...e, typed: name, amount: amount ?? formatQuantity(item.quantity), item, ok }
    }),
    [text, frequent, edits],
  )
  const isOn = (e: (typeof entries)[number]) => e.likely !== flipped.has(e.name)
  const chosen = entries.filter(isOn)
  const edit = (key: string, patch: { name?: string; amount?: string }) => setEdits(s => ({ ...s, [key]: { ...s[key], ...patch } }))
  const ready = chosen.length > 0 && chosen.every(e => e.ok) && !!target && frequent !== undefined && (target === NEW || current !== undefined)

  const paste = async () => {
    try {
      const s = await navigator.clipboard.readText()
      if (s.trim()) setText(text.trim() ? `${text.trimEnd()}\n${s}` : s)
      else snack(t('clipboard_empty'))
    } catch { snack(t('paste_manually')) }
  }

  const add = async () => {
    if (!ready || busy) return
    setBusy(true)
    try {
      const listId = target === NEW ? await repo.createList(t('default_list_name'), '🛒') : target!
      const r = await repo.addOrMerge(listId, target === NEW ? [] : current!, chosen.map(e => e.item))
      setText('')
      snack(`${t('added_items')}: ${r.names.join(', ')}`)
      nav(`/list/${listId}`, { replace: true })
    } catch {
      snack(t('add_failed'))
      setBusy(false)
    }
  }

  const addButton = (
    <button className="btn block" disabled={!ready || busy} onClick={add} data-testid="add_all">
      <Icon name="add" />{chosen.length ? plural('add_n_items', chosen.length) : t('add')}
    </button>
  )

  if (!lists) return <div className="screen"><TopBar title={t('quick_list')} back /><Loading /></div>

  return (
    <div className="screen">
      <TopBar back title={t('quick_list')} />
      <div className={`content pad ${wide ? 'split' : 'stack'}`}>
        <div className="stack">
        <textarea className="input message-box" value={text} onChange={e => setText(e.target.value)} placeholder={t('quick_list_hint')}
          aria-label={t('quick_list')} rows={wide ? 12 : 5} dir="auto" autoFocus={!text} data-testid="message_input" />
        {!!navigator.clipboard?.readText && (
          <button className="btn outline" onClick={paste} data-testid="paste_button"><Icon name="copy" />{t('paste_message')}</button>
        )}

        {lists.length > 0 && (
          <div>
            <div className="muted small">{t('add_to')}</div>
            <div className="chips" role="radiogroup" aria-label={t('add_to')}>
              {[...lists.map(l => ({ id: l.id, label: `${l.emoji} ${names[l.id]}` })), { id: NEW, label: `＋ ${t('new_list')}` }].map(o => (
                <button key={o.id} role="radio" aria-checked={target === o.id} className={`chip${target === o.id ? ' on' : ''}`}
                  onClick={() => setPicked(o.id)} data-testid={`target_${o.label}`}>{o.label}</button>
              ))}
            </div>
          </div>
        )}

        </div>
        <div className="stack">
        {entries.length > 0 && (
          <div className="message-items" data-testid="message_items">
            <div className="muted small" style={{ marginBottom: 8 }}>{t('quick_list_review')}</div>
            <div className="panel" style={{ margin: 0 }}>{entries.map((e, i) => {
              const on = isOn(e)
              return (
                <div key={i} className={`message-item${on ? '' : ' off'}`}>
                  <button type="button" className="icon-btn" role="checkbox" aria-checked={on} aria-label={e.typed} data-testid={`entry_${e.name}`}
                    onClick={() => setFlipped(s => { const n = new Set(s); if (n.has(e.name)) n.delete(e.name); else n.add(e.name); return n })}>
                    <Icon name={on ? 'check' : 'circle'} />
                  </button>
                  <span className="dot" data-aisle={e.item.category} />
                  <span className="grow">
                    <input value={e.typed} onChange={x => edit(e.name, { name: x.target.value })} aria-label={t('name')} aria-invalid={on && !e.typed.trim()} maxLength={120} dir="auto" data-testid={`entry_name_${e.name}`} />
                    {e.note && <div className="muted small">{e.note}</div>}
                  </span>
                  <input className="qty" value={e.amount} onChange={x => edit(e.name, { amount: x.target.value })} aria-label={`${t('amount')}: ${e.typed}`} aria-invalid={on && !e.ok} inputMode="decimal" data-testid={`entry_qty_${e.name}`} />
                  <span className="muted small unit">{unit(e.item.unit)}</span>
                </div>
              )
            })}</div>
          </div>
        )}
        {!!text.trim() && !entries.length && <div className="muted">{t('nothing_found')}</div>}
        {wide && addButton}
        </div>
      </div>
      {!wide && <div className="bottom-bar">{addButton}</div>}
    </div>
  )
}
