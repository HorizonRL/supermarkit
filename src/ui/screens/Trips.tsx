import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useAllTrips, useHistory, useList, useLists } from '../../data/hooks'
import { formatStopwatch } from '../../domain/session'
import { tripTime } from '../../domain/spending'
import { useI18n } from '../../i18n'
import type { ShoppingSession } from '../../model'
import { EmptyState, IconButton, TopBar } from '../components/common'

/** One finished trip: when, where, price and counts. */
export function TripCard({ s, label, onOpen }: { s: ShoppingSession; label?: string; onOpen?: () => void }) {
  const { t, price, dateTime } = useI18n()
  return (
    <div className="card" style={{ alignItems: 'flex-start', cursor: onOpen ? 'pointer' : undefined }} onClick={onOpen} data-testid="trip_card">
      <div className="grow">
        {label && <div className="title">{label}</div>}
        <div className={label ? 'muted' : 'title'}>{dateTime(s.finishedAt ?? s.startedAt)}</div>
        <div className="muted small">
          {s.storeName ? `${s.storeName} · ` : ''}{s.startedByName}
          {s.shoppingElapsedMs > 0 ? ` · ⏱ ${formatStopwatch(s.shoppingElapsedMs)}` : ''}
        </div>
        <div className="muted small">{t('history_counts', s.pickedCount, s.totalCount, s.notFoundCount)}</div>
        {s.group.length > 1 && <div className="tag">{t('combined_trip')}</div>}
      </div>
      <div style={{ fontWeight: 600, fontSize: 17 }} data-testid="trip_price">{s.price != null ? price(s.price) : '—'}</div>
    </div>
  )
}

export function HistoryScreen() {
  const { listId = '' } = useParams()
  const { t, plural, price } = useI18n()
  const list = useList(listId)
  const history = useHistory(listId)
  const sorted = useMemo(() => [...(history ?? [])].sort((a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0)), [history])
  const total = sorted.reduce((a, s) => a + (s.price ?? 0), 0)
  return (
    <div className="screen">
      <TopBar back title={t('history_of', list ? `${list.emoji} ${list.name}` : '')} />
      <div className="content">
        {history && sorted.length === 0 && <EmptyState emoji="🧾" title={t('no_history_title')} body={t('no_history_body')} />}
        {sorted.length > 0 && (
          <div className="cards" style={{ paddingBottom: 24 }}>
            <div className="card" style={{ background: 'var(--primary-c)', color: 'var(--on-primary-c)' }}>
              <div className="grow">
                <div className="small">{t('total_spent')}</div>
                <div style={{ fontSize: 26, fontWeight: 600 }} data-testid="history_total">{price(total)}</div>
              </div>
              <div>{plural('trips_count', sorted.length)}</div>
            </div>
            {sorted.map(s => <TripCard key={s.id} s={s} />)}
          </div>
        )}
      </div>
    </div>
  )
}

export function TripsScreen() {
  const { t } = useI18n()
  const nav = useNavigate()
  const trips = useAllTrips()
  const lists = useLists() ?? []
  const [filter, setFilter] = useState<string | null>(null)
  const shown = (trips ?? []).filter(r => !filter || r.listId.split('+').includes(filter))
  return (
    <div className="screen">
      <TopBar title={t('trips_title')} actions={<IconButton icon="settings" label={t('settings')} onClick={() => nav('/settings')} />} />
      <div className="content">
        {lists.length > 1 && (
          <div className="chips pad">
            <button className={`chip${filter === null ? ' on' : ''}`} onClick={() => setFilter(null)}>{t('all_lists')}</button>
            {lists.map(l => <button key={l.id} className={`chip${filter === l.id ? ' on' : ''}`} onClick={() => setFilter(l.id)}>{l.emoji} {l.name}</button>)}
          </div>
        )}
        {trips && shown.length === 0 && <EmptyState emoji="🧾" title={t('no_history_title')} body={t('no_history_body')} />}
        <div className="cards" style={{ paddingBottom: 24 }}>
          {shown.sort((a, b) => tripTime(b) - tripTime(a)).map(r => (
            <TripCard key={`${r.listId}/${r.session.id}`} s={r.session} label={`${r.listEmoji} ${r.listName}`} />
          ))}
        </div>
      </div>
    </div>
  )
}
