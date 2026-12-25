import { useEffect, useMemo, useState } from 'react'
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
        <div className="cards">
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
  const save = async () => {
    if (!name.trim()) return
    await repo.saveStore({ id: isNew ? '' : storeId, name: name.trim(), categoryOrder: order, itemOrder: {} })
    nav(-1)
  }

  return (
    <div className="screen">
      <TopBar back title={isNew ? t('new_store') : t('edit_store')} actions={!isNew && <IconButton icon="delete" label={t('delete_store')} onClick={() => setConfirmDelete(true)} testId="delete_store" />} />
      <div className="content stack" style={{ padding: '8px 16px 24px' }}>
        <div className="field">
          <label htmlFor="store_name">{t('store_name')}</label>
          <input id="store_name" className="input" value={name} onChange={e => setName(e.target.value)} autoFocus={isNew} data-testid="store_name" maxLength={80} />
        </div>
        <div className="muted small">{t('store_order_explain')}</div>
        <div className="panel" style={{ margin: 0 }}>
          {order.map((k, i) => (
            <div key={k} className="row order-row" data-aisle={k} style={{ minHeight: 52, padding: '4px 8px' }} data-testid={`order_${k}`}>
              <span className="muted place">{i + 1}</span>
              <span className="grow"><span className="sign">{category(k as Category)}</span></span>
              <IconButton icon="up" label={t('move_up')} onClick={() => move(i, -1)} disabled={i === 0} testId={`up_${k}`} />
              <IconButton icon="down" label={t('move_down')} onClick={() => move(i, 1)} disabled={i === order.length - 1} testId={`down_${k}`} />
            </div>
          ))}
        </div>
      </div>
      <div className="bottom-bar">
        <button className="btn block" onClick={save} disabled={!name.trim()} data-testid="save_store">{t('save')}</button>
      </div>
      {confirmDelete && (
        <Dialog title={t('delete_store')} onClose={() => setConfirmDelete(false)} actions={<>
          <button className="btn text" onClick={() => setConfirmDelete(false)}>{t('cancel')}</button>
          <button className="btn text danger" onClick={async () => { await repo.deleteStore(storeId); nav(-1) }}>{t('delete')}</button>
        </>}>
          <p className="muted">{name}</p>
        </Dialog>
      )}
    </div>
  )
}
