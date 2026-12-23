import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp, useLists, useStores } from '../../data/hooks'
import { TripConflictError } from '../../data/repo'
import { updateSettings, useSettings } from '../../data/settings'
import { useI18n } from '../../i18n'
import type { Store } from '../../model'
import { Dialog, useSnackbar } from '../components/common'
import { Icon } from '../components/icons'

export const tripPath = (listId: string, sessionId: string) => `/trip/${listId}/${sessionId}`

/** The store a new trip starts in: the last one used, or the only one there is. */
const usualStore = (stores: Store[], lastStoreId: string | null) =>
  stores.find(s => s.id === lastStoreId) ?? (stores.length === 1 ? stores[0] : null)

/**
 * Starts shopping a list right away, in the usual store (it can be changed on the trip screen).
 * [starting] is the list being started, to show it on its button.
 */
export function useStartTrip() {
  const { t } = useI18n()
  const { repo } = useApp()
  const { lastStoreId } = useSettings()
  const nav = useNavigate()
  const snack = useSnackbar()
  const [starting, setStarting] = useState<string | null>(null)
  const stores = useStores()
  const start = async (listId: string) => {
    if (starting) return
    setStarting(listId)
    try {
      const part = await repo.startTrip([listId], usualStore(stores ?? await repo.getStores(), lastStoreId), 'SHOPPING')
      nav(tripPath(part.listId, part.sessionId))
    } catch {
      snack(t('start_failed'))
    } finally {
      setStarting(null)
    }
  }
  return { start, starting }
}

/**
 * Picks the lists and the store for a new trip. Several lists make one combined trip, with items
 * merged into one aisle order. Lists already being shopped can't be added.
 */
export function StartTripDialog({ initialListIds, onClose }: { initialListIds: string[]; onClose: () => void }) {
  const { t, plural } = useI18n()
  const { repo } = useApp()
  const nav = useNavigate()
  const lists = useLists() ?? []
  const loadedStores = useStores()
  const stores = loadedStores ?? []
  const { lastStoreId } = useSettings()
  const [picked, setPicked] = useState<Set<string>>(new Set(initialListIds))
  const [store, setStore] = useState<Store | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const preset = useRef(false)
  useEffect(() => {
    if (preset.current || !loadedStores) return
    preset.current = true
    setStore(usualStore(loadedStores, lastStoreId))
  }, [loadedStores, lastStoreId])

  const toggle = (id: string) => setPicked(s => {
    const n = new Set(s)
    if (n.has(id)) n.delete(id); else n.add(id)
    return n
  })

  const start = async () => {
    const ids = lists.filter(l => picked.has(l.id)).map(l => l.id)
    if (!ids.length) { setError(t('pick_a_list')); return }
    setBusy(true)
    try {
      const part = await repo.startTrip(ids, store, 'SHOPPING')
      updateSettings({ lastStoreId: store?.id ?? null })
      onClose()
      nav(tripPath(part.listId, part.sessionId))
    } catch (e) {
      setError(e instanceof TripConflictError ? t('trip_conflict') : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      title={t('start_session_title')}
      onClose={onClose}
      testId="start_dialog"
      actions={<>
        <button className="btn text" onClick={onClose}>{t('cancel')}</button>
        <button className="btn" onClick={start} disabled={busy || picked.size === 0} data-testid="confirm_start">{t('start')}</button>
      </>}
    >
      <div className="stack">
        {lists.length > 1 && (
          <div>
            <div className="muted small" style={{ marginBottom: 6 }}>{t('trip_lists_explain')}</div>
            <div className="option-list">
              {lists.map(l => {
                const busyList = l.activeSessionId != null && !initialListIds.includes(l.id)
                return (
                  <button key={l.id} disabled={busyList} onClick={() => toggle(l.id)} data-testid={`trip_list_${l.name}`} role="checkbox" aria-checked={picked.has(l.id)} aria-label={l.name}>
                    <Icon name={picked.has(l.id) ? 'check' : 'circle'} />
                    <span style={{ fontSize: 20 }}>{l.emoji}</span>
                    <span className="grow">
                      <div>{l.name}</div>
                      <div className="muted small">{busyList ? t('list_busy') : plural('items_count', l.itemCount)}</div>
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        )}
        {stores.length > 0 && <div>
          <div className="muted small" style={{ marginBottom: 6 }}>{t('choose_store')}</div>
          <div className="option-list">
            {[null, ...stores].map(s => (
              <button key={s?.id ?? '-'} onClick={() => setStore(s)} data-testid={`start_store_${s?.name ?? 'none'}`} role="radio" aria-checked={store?.id === s?.id}>
                <Icon name={(store?.id ?? null) === (s?.id ?? null) ? 'check' : 'circle'} />
                <span>{s ? s.name : t('no_store_default_order')}</span>
              </button>
            ))}
          </div>
        </div>}
        {error && <div className="error-text">{error}</div>}
      </div>
    </Dialog>
  )
}
