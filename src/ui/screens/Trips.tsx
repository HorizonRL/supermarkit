import { useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAllTrips, useApp, useList, useLists } from '../../data/hooks'
import { parsePrice } from '../../domain/session'
import { paid, tripsByMonth, tripTime } from '../../domain/spending'
import { useI18n } from '../../i18n'
import type { TripRecord } from '../../model'
import { Dialog, EmptyState, IconButton, TopBar } from '../components/common'
import { Loading } from './Home'

/** Finished trips by month, each with what it cost. Tapping one shows its details, where the price can be set. */
function TripLog({ trips, oneList }: { trips: TripRecord[]; /** All from the same list, so don't repeat its name. */ oneList?: boolean }) {
  const { t, price, day, monthName } = useI18n()
  const [open, setOpen] = useState<TripRecord | null>(null)
  const months = useMemo(() => tripsByMonth(trips), [trips])
  if (!trips.length) return <EmptyState icon="receipt" title={t('no_history_title')} body={t('no_history_body')} />
  return (
    <>
      {months.map(m => (
        <section key={m.month}>
          <div className="section-title row-flex"><span className="grow">{monthName(m.month)}</span>{m.total > 0 && <span data-testid={`month_${m.month}`}>{price(m.total)}</span>}</div>
          <div className="panel">{m.trips.map(r => {
            const s = r.session
            return (
              <button key={`${r.listId}/${s.id}`} className="row trip-row" onClick={() => setOpen(r)} data-testid="trip_card">
                <span className="trip-emoji">{r.listEmoji}</span>
                <span className="grow">
                  <span className="name">{day(tripTime(r))}</span>
                  <span className="muted small clip">{[!oneList && r.listName, s.storeName].filter(Boolean).join(', ')}</span>
                  <span className="muted small clip trip-extra">{t('picked_n', s.pickedCount, s.totalCount)}</span>
                  <span className="muted small clip trip-extra">{s.startedByName}</span>
                </span>
                {s.price != null
                  ? <span className="price" data-testid="trip_price">{price(s.price)}</span>
                  : <span className="add-price" data-testid="trip_no_price">{t('add_price')}</span>}
              </button>
            )
          })}</div>
        </section>
      ))}
      {open && <TripDetails trip={open} onClose={() => setOpen(null)} />}
    </>
  )
}

function TripDetails({ trip, onClose }: { trip: TripRecord; onClose: () => void }) {
  const { t, dateTime, duration } = useI18n()
  const { repo } = useApp()
  const s = trip.session
  const [text, setText] = useState(s.price == null ? '' : s.price.toFixed(s.price % 1 ? 2 : 0))
  const facts: [string, string | null][] = [
    [t('trip_list'), `${trip.listEmoji} ${trip.listName}`],
    [t('trip_store'), s.storeName],
    [t('trip_shopper'), s.startedByName],
    [t('trip_items'), t('picked_n', s.pickedCount, s.totalCount) + (s.notFoundCount ? `, ${t('missing_n', s.notFoundCount)}` : '')],
    [t('shopping_time'), s.shoppingElapsedMs > 0 ? duration(s.shoppingElapsedMs) : null],
  ]
  const value = parsePrice(text)
  const save = () => {
    if (value === undefined) return
    if (value !== s.price) void repo.setTripPrice({ listId: s.listId, sessionId: s.id }, value)
    onClose()
  }
  return (
    <Dialog title={dateTime(tripTime(trip))} onClose={onClose} testId="trip_details" actions={<>
      <button className="btn text" onClick={onClose}>{t('close')}</button>
      <button className="btn" onClick={save} disabled={value === undefined} data-testid="save_price">{t('save')}</button>
    </>}>
      <form className="stack" onSubmit={e => { e.preventDefault(); save() }}>
        <dl className="facts">{facts.map(([k, v]) => v && <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <PriceField label={t('total_price')} value={text} onChange={setText} autoFocus={s.price == null} />
      </form>
    </Dialog>
  )
}

/** What was paid, with the currency beside the number. Says so when what was typed isn't a price. */
export function PriceField({ label, value, onChange, autoFocus }: { label: string; value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  const { t } = useI18n()
  const invalid = parsePrice(value) === undefined
  return (
    <div className="field">
      <label htmlFor="price">{label}</label>
      <div className="price-field" dir="ltr">
        <span aria-hidden="true">₪</span>
        <input id="price" className="input big" inputMode="decimal" autoComplete="off" autoFocus={autoFocus} value={value} onChange={e => onChange(e.target.value)} placeholder="0.00" aria-invalid={invalid} aria-describedby={invalid ? 'price_error' : undefined} data-testid="price_field" />
      </div>
      {invalid && <div className="error-text" role="alert" id="price_error">{t('invalid_price')}</div>}
    </div>
  )
}

export function HistoryScreen() {
  const { listId = '' } = useParams()
  const { t } = useI18n()
  const list = useList(listId)
  const trips = useAllTrips()
  const mine = useMemo(() => trips?.filter(r => r.listId.split('+').includes(listId)), [trips, listId])
  return (
    <div className="screen">
      <TopBar back title={t('history')} subtitle={list ? `${list.emoji} ${list.name}` : ''} />
      <div className="content">{mine ? <TripLog trips={mine} oneList /> : <Loading />}</div>
    </div>
  )
}

export function TripsScreen() {
  const { t, plural } = useI18n()
  const nav = useNavigate()
  const trips = useAllTrips()
  const lists = useLists() ?? []
  const [params, setParams] = useSearchParams()
  const filter = params.get('list')
  const setFilter = (id: string | null) => setParams(id ? { list: id } : {}, { replace: true })
  const shown = useMemo(() => (trips ?? []).filter(r => !filter || r.listId.split('+').includes(filter)), [trips, filter])
  const unpriced = shown.length - paid(shown).length
  return (
    <div className="screen">
      <TopBar title={t('trips_title')} actions={<IconButton icon="settings" label={t('settings')} onClick={() => nav('/settings')} />} />
      <div className="content">
        {lists.length > 1 && !!trips?.length && (
          <div className="chips pad">
            <button className={`chip${filter === null ? ' on' : ''}`} aria-pressed={filter === null} onClick={() => setFilter(null)}>{t('all_lists')}</button>
            {lists.map(l => <button key={l.id} className={`chip${filter === l.id ? ' on' : ''}`} aria-pressed={filter === l.id} onClick={() => setFilter(l.id)}>{l.emoji} {l.name}</button>)}
          </div>
        )}
        {unpriced > 0 && <div className="hint" data-testid="unpriced">{plural('unpriced_trips', unpriced)}</div>}
        {trips ? <TripLog trips={shown} oneList={!!filter} /> : <Loading />}
      </div>
    </div>
  )
}
