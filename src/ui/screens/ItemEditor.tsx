import { useEffect, useRef, useState } from 'react'
import { NOTE_MAX } from '../../domain/stored'
import { compressImage, type ImageSuggestion, safePicture, searchImages } from '../../data/images'
import { findInCatalog } from '../../domain/catalog'
import { maxAmount } from '../../domain/quickAdd'
import { useI18n } from '../../i18n'
import { CATEGORY_KEYS, type GroceryItem, UNITS } from '../../model'
import { Dialog, ItemThumb, Sheet, SidePanel, SwitchRow, useSnackbar } from '../components/common'
import { Icon } from '../components/icons'

const PICS_IN_ROW = 4

/**
 * Edits an item, in a sheet or ([docked]) in a panel beside the list. The list stays usable next to the panel, so
 * [onDraft] reports unsaved changes (null = none), and changes made to the item in the list show up here.
 * Closing keeps the changes, and offers to undo them.
 */
export function ItemEditorSheet({ initial, docked, onDraft, onClose, onSave, onDelete }: {
  initial: GroceryItem
  docked?: boolean
  onDraft?: (item: GroceryItem | null) => void
  onClose: () => void
  onSave: (item: GroceryItem) => void
  onDelete: (item: GroceryItem) => void
}) {
  const { t, category, unit } = useI18n()
  const [item, setItem] = useState(initial)
  const [qtyText, setQtyText] = useState(String(initial.quantity))
  const [pics, setPics] = useState<ImageSuggestion[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [allPics, setAllPics] = useState(false)
  const [showUrl, setShowUrl] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const set = (patch: Partial<GroceryItem>) => setItem(i => ({ ...i, ...patch }))

  const search = async () => {
    setSearching(true)
    const entry = findInCatalog(item.name)
    setPics(await searchImages(entry?.en ?? item.name))
    setSearching(false)
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (!initial.picture && initial.name) void search() }, [])

  const qty = Number(qtyText.replace(',', '.'))
  const qtyOk = Number.isFinite(qty) && qty > 0 && qty <= maxAmount(item.unit)
  const valid = item.name.trim() !== '' && qtyOk

  // A field that can't be saved keeps its old value, so it doesn't take the other changes down with it.
  const result = { ...item, name: item.name.trim() || initial.name, quantity: qtyOk ? qty : initial.quantity }

  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    set({ quantity: initial.quantity, unit: initial.unit, noNeed: initial.noNeed })
    setQtyText(String(initial.quantity))
  }, [initial.quantity, initial.unit, initial.noNeed])
  const changed = (Object.keys(result) as (keyof GroceryItem)[]).some(k => result[k] !== initial[k])
  useEffect(() => { onDraft?.(changed ? result : null) })
  const snack = useSnackbar()
  const close = () => {
    if (!changed) { onClose(); return }
    onSave(result)
    snack(t('changes_saved'), { label: t('undo'), run: () => onSave(initial) })
  }
  const Frame = docked ? SidePanel : Sheet

  return (
    <Frame onClose={close} label={t('edit_item')}>
      <form className="stack" onSubmit={e => { e.preventDefault(); if (valid) onSave(result) }}>
        <div className="row-flex">
          <ItemThumb picture={item.picture} category={item.category} size={64} />
          <div className="field grow" style={{ flex: 1 }}>
            <label htmlFor="item_name">{t('name')}</label>
            <input id="item_name" className="input" value={item.name} onChange={e => set({ name: e.target.value })} data-testid="item_name" maxLength={120} />
          </div>
        </div>

        <div className="row-flex">
          <div className="field" style={{ flex: 1 }}>
            <label htmlFor="item_qty">{t('amount')}</label>
            <input id="item_qty" className="input" inputMode="decimal" value={qtyText} onChange={e => setQtyText(e.target.value)} aria-invalid={!qtyOk} aria-describedby={qtyOk ? undefined : 'qty_error'} data-testid="item_qty" />
          </div>
          <div className="field" style={{ flex: 1 }}>
            <label htmlFor="item_unit">{t('unit')}</label>
            <select id="item_unit" className="input" value={item.unit} onChange={e => set({ unit: e.target.value as GroceryItem['unit'] })} data-testid="item_unit">
              {UNITS.map(u => <option key={u} value={u}>{unit(u)}</option>)}
            </select>
          </div>
        </div>
        {!qtyOk && <div className="error-text" role="alert" id="qty_error" style={{ marginTop: -8 }}>{t('invalid_amount', maxAmount(item.unit))}</div>}

        <div className="field">
          <label htmlFor="item_note">{t('item_note')}</label>
          <textarea id="item_note" className="input" rows={2} maxLength={NOTE_MAX} value={item.note}
            onChange={e => set({ note: e.target.value })} placeholder={t('item_note_hint')} data-testid="item_note" />
        </div>

        <div className="field">
          <span className="label" id="item_type">{t('type')}</span>
          <div className="chips wrap" role="group" aria-labelledby="item_type">
            {CATEGORY_KEYS.map(c => (
              <button type="button" key={c} aria-pressed={item.category === c} className={`chip${item.category === c ? ' on' : ''}`} data-aisle={c} onClick={() => set({ category: c })} data-testid={`cat_${c}`}>
                <span className="dot" />{category(c)}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span className="label">{t('picture')}</span>
          <div className="row-flex" style={{ flexWrap: 'wrap' }}>
            <button type="button" className="btn tonal" onClick={() => fileRef.current?.click()}><Icon name="photo" />{t('upload_photo')}</button>
            <button type="button" className="btn tonal" onClick={() => setShowUrl(true)}><Icon name="link" />{t('image_url')}</button>
            {item.picture && <button type="button" className="btn text danger" onClick={() => set({ picture: null })}>{t('remove')}</button>}
          </div>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={async e => {
            const f = e.target.files?.[0]
            if (f) { const uri = await compressImage(f); if (uri) set({ picture: uri }) }
            e.target.value = ''
          }} />
          <div className="row-flex" style={{ marginTop: 6 }}>
            <span className="muted small grow" style={{ flex: 1 }}>{t('suggested_pictures')}</span>
            <button type="button" className="btn text" onClick={search} disabled={searching || !item.name.trim()}>{t('search_again')}</button>
          </div>
          {searching && <div className="muted small">{t('searching')}</div>}
          {!searching && pics?.length === 0 && <div className="muted small">{t('no_pictures_found')}</div>}
          {!!pics?.length && (
            <div className={`pic-grid${allPics ? '' : ' one'}`}>
              {(allPics ? pics : pics.slice(0, PICS_IN_ROW)).map(p => (
                <button type="button" key={p.thumbUrl} className={item.picture === p.fullUrl ? 'on' : ''} title={p.source} onClick={() => set({ picture: p.fullUrl })}>
                  <img src={p.thumbUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />
                </button>
              ))}
            </div>
          )}
          {!allPics && (pics?.length ?? 0) > PICS_IN_ROW && <button type="button" className="btn text" onClick={() => setAllPics(true)} data-testid="more_pictures">{t('more_pictures')}</button>}
        </div>

        <div style={{ margin: '0 -14px' }}>
          <SwitchRow title={t('no_need_this_time')} subtitle={t('no_need_explain')} checked={item.noNeed} onChange={v => set({ noNeed: v })} testId="item_no_need" />
        </div>

        <div className="row-flex sheet-actions">
          {initial.id && (
            <button type="button" className="btn text danger" onClick={() => onDelete(initial)} data-testid="delete_item"><Icon name="delete" />{t('delete')}</button>
          )}
          <span className="spacer" />
          <button type="submit" className="btn" disabled={!valid} data-testid="save_item">{t('save')}</button>
        </div>
      </form>
      {showUrl && <UrlDialog initial={item.picture?.startsWith('http') ? item.picture : ''} onClose={() => setShowUrl(false)} onSave={url => { set({ picture: url }); setShowUrl(false) }} />}
    </Frame>
  )
}

function UrlDialog({ initial, onClose, onSave }: { initial: string; onClose: () => void; onSave: (url: string) => void }) {
  const { t } = useI18n()
  const [url, setUrl] = useState(initial)
  const ok = safePicture(url.trim()) !== null && /^https?:/i.test(url.trim())
  return (
    <Dialog title={t('image_url')} onClose={onClose} actions={<>
      <button className="btn text" onClick={onClose}>{t('cancel')}</button>
      <button className="btn" disabled={!ok} onClick={() => onSave(url.trim())}>{t('save')}</button>
    </>}>
      <input className="input" autoFocus value={url} onChange={e => setUrl(e.target.value)} placeholder="https://…" inputMode="url" />
    </Dialog>
  )
}
