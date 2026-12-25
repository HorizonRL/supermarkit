import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAllTrips } from '../../data/hooks'
import { formatStopwatch } from '../../domain/session'
import {
  byList, byShopper, byStore, inPeriod, monthly, monthOverMonth, paid, paymentsByMonth, type Share, type SpendingPeriod,
  summary, thisMonthTotal, tripTime,
} from '../../domain/spending'
import { useI18n } from '../../i18n'
import { EmptyState, IconButton, TopBar } from '../components/common'

export function SpendingScreen() {
  const { t } = useI18n()
  const nav = useNavigate()
  const [tab, setTab] = useState<'payments' | 'analysis'>('payments')
  return (
    <div className="screen">
      <TopBar title={t('tab_spending')} actions={<IconButton icon="settings" label={t('settings')} onClick={() => nav('/settings')} />} />
      <div className="pad" style={{ marginBottom: 8 }}>
        <div className="segmented">
          <button className={tab === 'payments' ? 'on' : ''} onClick={() => setTab('payments')} data-testid="tab_payments">{t('payments')}</button>
          <button className={tab === 'analysis' ? 'on' : ''} onClick={() => setTab('analysis')} data-testid="tab_analysis">{t('analysis')}</button>
        </div>
      </div>
      <div className="content">{tab === 'payments' ? <Payments /> : <Analysis />}</div>
    </div>
  )
}

function Payments() {
  const { t, plural, price, monthName, date } = useI18n()
  const trips = useAllTrips()
  const now = Date.now()
  const groups = useMemo(() => paymentsByMonth(trips ?? []), [trips])
  if (!trips) return null
  const unpriced = trips.length - paid(trips).length
  if (!groups.length) return <EmptyState icon="receipt" title={t('no_payments_title')} body={t('no_payments_body')} />
  return (
    <>
      <div className="stat-grid">
        <div className="stat"><div className="muted small">{t('this_month')}</div><div className="v" data-testid="this_month_total">{price(thisMonthTotal(trips, now))}</div></div>
        <div className="stat"><div className="muted small">{t('all_time')}</div><div className="v">{price(groups.reduce((a, g) => a + g.total, 0))}</div></div>
      </div>
      {unpriced > 0 && <div className="hint">{plural('unpriced_trips', unpriced)}</div>}
      {groups.map(g => (
        <section key={g.month}>
          <div className="section-title row-flex"><span className="spacer" style={{ flex: 1 }}>{monthName(g.month)}</span><span>{price(g.total)}</span></div>
          <div className="panel">{g.trips.map(r => (
            <div key={`${r.listId}/${r.session.id}`} className="row" style={{ minHeight: 56 }}>
              <span style={{ fontSize: 22 }}>{r.listEmoji}</span>
              <div className="grow">
                <div className="name">{date(tripTime(r))}</div>
                <div className="muted small">{[r.listName, r.session.storeName, r.session.startedByName].filter(Boolean).join(', ')}</div>
              </div>
              <span className="price">{price(r.session.price ?? 0)}</span>
            </div>
          ))}</div>
        </section>
      ))}
    </>
  )
}

function Analysis() {
  const { t, price, monthShort, monthName, plural } = useI18n()
  const trips = useAllTrips()
  const [period, setPeriod] = useState<SpendingPeriod>(6)
  const [selected, setSelected] = useState<string | null>(null)
  const now = Date.now()
  if (!trips) return null
  const inP = inPeriod(trips, period, now)
  const sum = summary(inP)
  const months = monthly(trips, period, now)
  const max = Math.max(1, ...months.map(m => m.total))
  const mom = monthOverMonth(trips, now)
  const sel = months.find(m => m.month === selected)
  const periods: [SpendingPeriod, string][] = [[3, t('period_3m')], [6, t('period_6m')], [12, t('period_12m')], [null, t('period_all')]]

  return (
    <div className="stack" style={{ gap: 4 }}>
      <div className="chips pad">
        {periods.map(([p, label]) => <button key={label} className={`chip${period === p ? ' on' : ''}`} onClick={() => setPeriod(p)}>{label}</button>)}
      </div>
      {sum.paidTrips === 0 ? <EmptyState icon="insights" title={t('no_trips_in_period')} /> : (
        <>
          <div className="stat-grid">
            <div className="stat">
              <div className="muted small">{t('total_spent')}</div>
              <div className="v" data-testid="analysis_total">{price(sum.total)}</div>
              {mom != null && <div className="small" style={{ color: mom > 0 ? 'var(--error)' : 'var(--ok)' }}>{t('vs_last_month', `${mom > 0 ? '+' : ''}${mom.toFixed(0)}%`)}</div>}
            </div>
            <div className="stat"><div className="muted small">{t('paid_trips')}</div><div className="v">{sum.paidTrips}</div></div>
            <div className="stat"><div className="muted small">{t('avg_per_trip')}</div><div className="v">{sum.avgPerTrip != null ? price(sum.avgPerTrip) : '—'}</div></div>
            <div className="stat"><div className="muted small">{t('avg_shopping_time')}</div><div className="v">{sum.avgDurationMs != null ? formatStopwatch(sum.avgDurationMs) : '—'}</div></div>
          </div>
          <div className="section-title">{t('spending_by_month')}</div>
          <div className="bars" dir="ltr">
            {months.map(m => (
              <button key={m.month} className={selected === m.month ? 'on' : ''} onClick={() => setSelected(selected === m.month ? null : m.month)} title={`${monthName(m.month)}: ${price(m.total)}`}>
                <div className="bar" style={{ height: `${(m.total / max) * 100}%` }} />
                <span className="lbl">{monthShort(m.month)}</span>
              </button>
            ))}
          </div>
          {sel && <div className="hint">{monthName(sel.month)}: {price(sel.total)}, {plural('trips_count', sel.trips)}</div>}
          <Breakdown title={t('by_store')} shares={byStore(inP)} fallback={t('no_store_default_order')} />
          <Breakdown title={t('by_list')} shares={byList(inP)} />
          <Breakdown title={t('by_shopper')} shares={byShopper(inP)} />
        </>
      )}
    </div>
  )
}

function Breakdown({ title, shares, fallback }: { title: string; shares: Share[]; fallback?: string }) {
  const { price, plural } = useI18n()
  if (!shares.length) return null
  return (
    <section>
      <div className="section-title">{title}</div>
      <div className="panel">{shares.map(s => (
        <div key={s.key} className="share-row">
          <div className="row-flex">
            <span style={{ flex: 1 }}>{s.label || fallback}</span>
            <span className="muted small">{plural('trips_count', s.trips)}</span>
            <b>{price(s.total)}</b>
          </div>
          <div className="meter"><div style={{ width: `${s.fraction * 100}%` }} /></div>
        </div>
      ))}</div>
    </section>
  )
}
