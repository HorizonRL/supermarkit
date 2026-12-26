import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAllTrips } from '../../data/hooks'
import {
  byList, byShopper, byStore, inPeriod, monthly, monthOverMonth, paid, type Share, type SpendingPeriod, summary, thisMonthTotal,
} from '../../domain/spending'
import { useI18n } from '../../i18n'
import { EmptyState, IconButton, TopBar } from '../components/common'
import { Loading } from './Home'

/** How much is spent: per month, per store, per list and per shopper. The trips themselves are on their own screen. */
export function SpendingScreen() {
  const { t } = useI18n()
  const nav = useNavigate()
  const trips = useAllTrips()
  return (
    <div className="screen">
      <TopBar title={t('tab_spending')} actions={<IconButton icon="settings" label={t('settings')} onClick={() => nav('/settings')} />} />
      <div className="content">
        {!trips ? <Loading /> : paid(trips).length ? <Analysis trips={trips} /> : (
          <EmptyState icon="insights" title={t('no_payments_title')} body={t('no_payments_body')}>
            {trips.length > 0 && <button className="btn" onClick={() => nav('/trips')} data-testid="to_trips">{t('add_price')}</button>}
          </EmptyState>
        )}
      </div>
    </div>
  )
}

function Analysis({ trips }: { trips: NonNullable<ReturnType<typeof useAllTrips>> }) {
  const { t, price, monthShort, monthName, plural, duration, percent } = useI18n()
  const nav = useNavigate()
  const [period, setPeriod] = useState<SpendingPeriod>(6)
  const [selected, setSelected] = useState<string | null>(null)
  const now = Date.now()
  const inP = inPeriod(trips, period, now)
  const sum = summary(inP)
  const months = monthly(trips, period, now)
  const max = Math.max(1, ...months.map(m => m.total))
  const mom = monthOverMonth(trips, now)
  const sel = months.find(m => m.month === selected)
  const unpriced = inP.length - sum.paidTrips
  const periods: [SpendingPeriod, string][] = [[3, t('period_3m')], [6, t('period_6m')], [12, t('period_12m')], [null, t('period_all')]]
  // With a single entry there's nothing to compare.
  const parts = ([[t('by_store'), byStore(inP)], [t('by_list'), byList(inP)], [t('by_shopper'), byShopper(inP)]] as [string, Share[]][])
    .filter(([, shares]) => shares.length > 1)

  return (
    <>
      <div className="chips pad" role="group" aria-label={t('period')}>
        {periods.map(([p, label]) => <button key={label} className={`chip${period === p ? ' on' : ''}`} aria-pressed={period === p} onClick={() => setPeriod(p)}>{label}</button>)}
      </div>
      {sum.paidTrips === 0 ? <EmptyState icon="insights" title={t('no_trips_in_period')} /> : (
        <div className={parts.length ? 'split wide-start' : ''}>
          <div>
            <div className="stat-grid">
              <div className="stat">
                <div className="muted small">{t('this_month')}</div>
                <div className="v" data-testid="this_month_total">{price(thisMonthTotal(trips, now))}</div>
                {mom != null && <div className="small" style={{ color: mom > 0 ? 'var(--error)' : 'var(--ok)' }}>{t('vs_last_month', percent(mom))}</div>}
              </div>
              <div className="stat">
                <div className="muted small">{t('total_spent')}</div>
                <div className="v" data-testid="analysis_total">{price(sum.total)}</div>
                <div className="muted small">{plural('trips_count', sum.paidTrips)}</div>
              </div>
              <div className="stat"><div className="muted small">{t('avg_per_trip')}</div><div className="v">{sum.avgPerTrip != null ? price(sum.avgPerTrip) : '—'}</div></div>
              <div className="stat"><div className="muted small">{t('avg_shopping_time')}</div><div className="v">{sum.avgDurationMs != null ? duration(sum.avgDurationMs) : '—'}</div></div>
            </div>
            {unpriced > 0 && <button className="note-link" onClick={() => nav('/trips')} data-testid="to_trips">{plural('unpriced_left_out', unpriced)}</button>}
            <div className="section-title">{t('spending_by_month')}</div>
            <div className="bars" dir="ltr">
              {months.map(m => (
                <button key={m.month} className={selected === m.month ? 'on' : ''} aria-pressed={selected === m.month} aria-label={`${monthName(m.month)}: ${price(m.total)}`}
                  onClick={() => setSelected(selected === m.month ? null : m.month)} title={`${monthName(m.month)}: ${price(m.total)}`}>
                  {months.length <= 6 && m.total > 0 && <span className="val">{Math.round(m.total).toLocaleString()}</span>}
                  <span className="bar" style={{ height: `${(m.total / max) * 82}%` }} />
                  <span className="lbl">{monthShort(m.month)}</span>
                </button>
              ))}
            </div>
            {sel && <div className="hint" role="status">{monthName(sel.month)}: {price(sel.total)}, {plural('trips_count', sel.trips)}</div>}
          </div>
          {parts.length > 0 && <div>{parts.map(([title, shares]) => <Breakdown key={title} title={title} shares={shares} />)}</div>}
        </div>
      )}
    </>
  )
}

function Breakdown({ title, shares }: { title: string; shares: Share[] }) {
  const { t, price, plural } = useI18n()
  return (
    <section>
      <div className="section-title">{title}</div>
      <div className="panel">{shares.map(s => (
        <div key={s.key} className="share-row">
          <div className="row-flex">
            <span className="grow">{s.label || t('no_store_default_order')}</span>
            <span className="muted small">{plural('trips_count', s.trips)}</span>
            <b>{price(s.total)}</b>
          </div>
          <div className="meter"><div style={{ width: `${s.fraction * 100}%` }} /></div>
        </div>
      ))}</div>
    </section>
  )
}
