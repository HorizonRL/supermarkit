import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useAllTrips, useApp, useStores } from '../../data/hooks'
import { byStore } from '../../domain/spending'
import { useI18n } from '../../i18n'
import { CATEGORY_KEYS, type Category, DEFAULT_ORDER } from '../../model'
import { Dialog, EmptyState, IconButton, TopBar } from '../components/common'
import { Icon } from '../components/icons'

export function StoresScreen({ tab }: { tab?: boolean }) {
  const { t, plural, price } = useI18n()
  const nav = useNavigate()
  const stores = useStores()
  const trips = useAllTrips() ?? []
  const stats = useMemo(() => new Map(byStore(trips).map(s => [s.key, s])), [trips])
  const tripCount = (id: string) => trips.filter(r => r.session.storeId === id).length
  return (
    <div className="screen">
      <TopBar back={!tab} title={t('stores')} actions={tab && <IconButton icon="settings" label={t('settings')} onClick={() => nav('/settings')} />} />
      <div className="content">
        {stores && stores.length === 0 && <EmptyState icon="store" title={t('no_stores_title')} body={t('no_stores_body')} />}
        <div className="cards tiles">
          {stores?.map(s => {
            const n = tripCount(s.id)
            const spent = stats.get(s.id)?.total
            return (
              <button key={s.id} className="card" onClick={() => nav(`/stores/${s.id}`)} data-testid={`store_${s.name}`}>
                <div className="grow">
                  <div className="title">{s.name}</div>
                  <div className="muted">
                    {n ? plural('trips_count', n) : t('store_no_trips')}{spent ? `, ${t('store_spent', price(spent))}` : ''}
                  </div>
                </div>
                <Icon name="chevron" className="chev" />
              </button>
            )
          })}
          {stores && (
            <button className={`btn block${stores.length ? ' outline' : ''}`} onClick={() => nav('/stores/new')} data-testid="new_store"><Icon name="add" />{t('new_store')}</button>
          )}
        </div>
      </div>
    </div>
  )
}

export function StoreEditorScreen() {
  const { storeId = 'new' } = useParams()
  const isNew = storeId === 'new'
  const { t, category } = useI18n()
  const { repo } = useApp()
  const nav = useNavigate()
  const stores = useStores()
  const [name, setName] = useState('')
  const [order, setOrder] = useState<string[]>(DEFAULT_ORDER)
  const [loaded, setLoaded] = useState(isNew)
  const [confirmDelete, setConfirmDelete] = useState(false)
  /** The type being dragged to a new place. */
  const [dragged, setDragged] = useState<string | null>(null)

  useEffect(() => {
    if (loaded || !stores) return
    const s = stores.find(x => x.id === storeId)
    if (s) {
      setName(s.name)
      // Keep any types added since the store was saved, at the end.
      setOrder([...s.categoryOrder.filter(k => CATEGORY_KEYS.includes(k as Category)), ...DEFAULT_ORDER.filter(k => !s.categoryOrder.includes(k))])
    }
    setLoaded(true)
  }, [stores, storeId, loaded])

  const move = (i: number, d: number) => setOrder(o => {
    const n = [...o]
    const j = i + d
    if (j < 0 || j >= n.length) return o
    ;[n[i], n[j]] = [n[j], n[i]]
    return n
  })
  // A new store is saved with a button; after that, changes are saved as they're made and when leaving.
  const latest = useRef({ name, order })
  latest.current = { name, order }
  const unsaved = useRef(false)
  const flush = useCallback(() => {
    const s = latest.current
    if (!unsaved.current || !s.name.trim()) return
    unsaved.current = false
    void repo.saveStore({ id: storeId, name: s.name.trim(), categoryOrder: s.order, itemOrder: {} })
  }, [repo, storeId])
  const ready = useRef(false)
  useEffect(() => {
    if (isNew || !loaded) return
    if (!ready.current) { ready.current = true; return }
    unsaved.current = true
    if (dragged) return
    const timer = setTimeout(flush, 500)
    return () => clearTimeout(timer)
  }, [name, order, dragged, isNew, loaded, flush])
  useEffect(() => flush, [flush])

  const create = async () => {
    if (!name.trim()) return
    await repo.saveStore({ id: '', name: name.trim(), categoryOrder: order, itemOrder: {} })
    nav(-1)
  }

  // Dragging works the same with a finger and with a mouse, and scrolls the page near its edges.
  useEffect(() => {
    if (!dragged) return
    let at: { x: number; y: number } | null = null
    const place = () => {
      if (!at) return
      const over = document.elementFromPoint(at.x, at.y)?.closest<HTMLElement>('[data-order]')?.dataset.order
      if (over && over !== dragged) setOrder(o => { const n = o.filter(x => x !== dragged); n.splice(o.indexOf(over), 0, dragged); return n })
    }
    const move = (e: PointerEvent) => { at = { x: e.clientX, y: e.clientY }; place() }
    const scroll = setInterval(() => {
      const d = !at ? 0 : at.y < 120 ? -9 : at.y > innerHeight - 110 ? 9 : 0
      if (d) { scrollBy(0, d); place() }
    }, 16)
    const end = () => setDragged(null)
    addEventListener('pointermove', move)
    addEventListener('pointerup', end)
    addEventListener('pointercancel', end)
    return () => {
      clearInterval(scroll)
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', end)
      removeEventListener('pointercancel', end)
    }
  }, [dragged])

  return (
    <div className="screen">
      <TopBar back title={isNew ? t('new_store') : t('edit_store')} actions={!isNew && <IconButton icon="delete" label={t('delete_store')} onClick={() => setConfirmDelete(true)} testId="delete_store" />} />
      <div className="content stack narrow" style={{ padding: '8px 16px 24px' }}>
        <div className="field">
          <label htmlFor="store_name">{t('store_name')}</label>
          <input id="store_name" className="input" autoComplete="off" value={name} onChange={e => setName(e.target.value)} autoFocus={isNew} data-testid="store_name" maxLength={80} />
        </div>
        <div className="muted small">{t('store_order_explain')}{!isNew && ` ${t('saves_itself')}`}</div>
        <div className={`panel${dragged ? ' sorting' : ''}`} style={{ margin: 0 }}>
          {order.map((k, i) => (
            <div key={k} className="row order-row" data-aisle={k} data-order={k} data-testid={`order_${k}`} data-dragged={dragged === k || undefined}
              onPointerDown={e => {
                // With a mouse the whole row can be dragged; a finger needs the handle, or the page couldn't scroll.
                const el = e.target as HTMLElement
                if (e.button !== 0 || el.closest('button') || (e.pointerType !== 'mouse' && !el.closest('.grip'))) return
                e.preventDefault()
                navigator.vibrate?.(12)
                setDragged(k)
              }}>
              <span className="grip" title={t('drag_to_order', category(k as Category))}><Icon name="drag" /></span>
              <span className="muted place">{i + 1}</span>
              <span className="grow"><span className="sign">{category(k as Category)}</span></span>
              <IconButton icon="up" label={`${t('move_up')}: ${category(k as Category)}`} onClick={() => move(i, -1)} disabled={i === 0} testId={`up_${k}`} />
              <IconButton icon="down" label={`${t('move_down')}: ${category(k as Category)}`} onClick={() => move(i, 1)} disabled={i === order.length - 1} testId={`down_${k}`} />
            </div>
          ))}
        </div>
      </div>
      {isNew && <div className="bottom-bar">
        <button className="btn block" onClick={create} disabled={!name.trim()} data-testid="save_store">{t('save')}</button>
      </div>}
      {confirmDelete && (
        <Dialog title={t('delete_store')} onClose={() => setConfirmDelete(false)} actions={<>
          <button className="btn text" onClick={() => setConfirmDelete(false)}>{t('cancel')}</button>
          <button className="btn destroy" onClick={async () => { unsaved.current = false; await repo.deleteStore(storeId); nav(-1) }}>{t('delete')}</button>
        </>}>
          <p className="muted">{name}</p>
        </Dialog>
      )}
    </div>
  )
}
