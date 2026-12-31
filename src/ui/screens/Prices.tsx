import { useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useApp, useItems, useList } from '../../data/hooks'
import { usePriceIndex } from '../../data/priceIndex'
import { compareList, isLoose, type ItemQuote, type PriceIndex, type Product, queryFor, quoteItem, searchProducts } from '../../domain/prices'
import { formatQuantity } from '../../domain/session'
import { useI18n } from '../../i18n'
import type { GroceryItem } from '../../model'
import { EmptyState, ItemThumb, Sheet, TopBar } from '../components/common'
import { Icon } from '../components/icons'
import { Loading } from './Home'

/** What a list costs at each of the large chains, from the chains' own published prices. */
export function PricesScreen() {
  const { listId = '' } = useParams()
  const { t, plural, price, date } = useI18n()
  const list = useList(listId)
  const items = useItems(listId)
  const { index, error } = usePriceIndex()
  const [open, setOpen] = useState<string | null>(null)
  const [picking, setPicking] = useState<GroceryItem | null>(null)

  const needed = useMemo(() => (items ?? []).filter(i => !i.noNeed), [items])
  const quotes = useMemo(() => (index ? needed.map(i => quoteItem(index, i)) : []), [index, needed])
  const totals = useMemo(() => (index ? compareList(index, quotes) : []), [index, quotes])
  const cheapest = totals[0]?.total ?? 0
  const unsure = quotes.filter(q => q.unsure).length

  return (
    <div className="screen">
      <TopBar back title={t('compare_prices')} subtitle={list ? `${list.emoji} ${list.name}` : ''} />
      <div className="content">
        {error ? <EmptyState icon="searchOff" title={t('prices_unavailable')} body={t('prices_unavailable_body')} />
          : !index || !items ? <Loading />
          : needed.length === 0 ? <EmptyState icon="receipt" title={t('prices_empty')} />
          : (
            <div className="split">
              <div>
              {unsure > 0 && <div className="hint" role="status" data-testid="unsure_note">{plural('unsure_n', unsure)}</div>}
              <div className="cards" style={{ paddingBottom: 8 }}>
                {cheapest > 0 && totals.map((c, rank) => (
                  <div key={c.chain.id} className={`card chain-card${rank === 0 ? ' best' : ''}`} data-testid={`chain_${c.chain.id}`}>
                    <div className="rank">{rank + 1}</div>
                    <div className="grow">
                      <div className="title">{c.chain.name}</div>
                      <div className="muted small">
                        {rank === 0 ? t('cheapest') : t('more_than_cheapest', price(c.total - cheapest), Math.round(((c.total - cheapest) / cheapest) * 100))}
                        {c.estimated > 0 && `, ${t('estimated_n', c.estimated)}`}
                      </div>
                    </div>
                    <div className="chain-total" data-testid={`total_${c.chain.id}`}>{price(c.total)}</div>
                  </div>
                ))}
              </div>
              <p className="hint">{t('prices_note', date(new Date(index.updated).getTime()))}</p>
              </div>

              <div>
              <div className="section-title">{t('prices_items')}</div>
              <div className="panel">{quotes.map(q => (
                <QuoteRow key={q.item.id} q={q} index={index} open={open === q.item.id}
                  onToggle={() => setOpen(open === q.item.id ? null : q.item.id)} onPick={() => setPicking(q.item)} />
              ))}</div>
              </div>
            </div>
          )}
      </div>
      {picking && index && <ProductPicker index={index} item={picking} listId={listId} onClose={() => setPicking(null)} />}
    </div>
  )
}

function QuoteRow({ q, index, open, onToggle, onPick }: { q: ItemQuote; index: PriceIndex; open: boolean; onToggle: () => void; onPick: () => void }) {
  const { t, price, short } = useI18n()
  const costs = q.perChain.filter(c => c != null).map(c => c!.cost)
  const min = costs.length ? Math.min(...costs) : null
  const loose = isLoose(q.item)
  return (
    <div className="quote">
      <button className="row" onClick={onToggle} aria-expanded={open} data-testid={`quote_${q.item.name}`}>
        {q.item.picture && <ItemThumb picture={q.item.picture} category={q.item.category} size={44} />}
        <div className="grow">
          <div className="name">{q.item.name} <span className="muted small">{short(q.item.quantity, q.item.unit)}</span></div>
          <div className="muted small" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {q.unsure && <b className="check-product">{t('check_product')}: </b>}
            {q.product ? (loose && !q.unsure ? t('loose_by_weight') : q.product.name) : t('no_product_found')}
          </div>
        </div>
        <div style={{ textAlign: 'end' }}>
          {min != null ? <><div className="small muted">{t('from')}</div><b>{price(min)}</b></> : <span className="muted">—</span>}
        </div>
      </button>
      {open && (
        <div className="quote-detail">
          {index.chains.map((ch, i) => {
            const c = q.perChain[i]
            return (
              <div key={ch.id} className="row-flex quote-line">
                <span style={{ flex: 1 }}>{ch.name}</span>
                {c ? (
                  <span className="muted small" style={{ flex: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {c.similar ? `≈ ${c.product.name}` : loose ? c.product.name : ''}
                  </span>
                ) : <span className="muted small" style={{ flex: 2 }}>{t('not_sold')}</span>}
                <b style={{ minWidth: 64, textAlign: 'end' }}>{c ? `${c.approx ? '~' : ''}${price(c.cost)}` : '—'}</b>
              </div>
            )
          })}
          {q.product && !loose && (
            <div className="muted small" style={{ marginTop: 4 }}>
              {q.product.name}{q.product.size ? `, ${formatQuantity(q.product.size)} ${q.product.sizeUnit}` : ''}
            </div>
          )}
          <button className="btn tonal" style={{ marginTop: 8 }} onClick={onPick} data-testid={`pick_${q.item.name}`}>
            <Icon name="edit" />{t('choose_product')}
          </button>
        </div>
      )}
    </div>
  )
}

function ProductPicker({ index, item, listId, onClose }: { index: PriceIndex; item: GroceryItem; listId: string; onClose: () => void }) {
  const { t, price } = useI18n()
  const { repo } = useApp()
  const [query, setQuery] = useState(queryFor(item))
  const results = useMemo(() => searchProducts(index, query, 40, isLoose(item), true), [index, query, item])
  const choose = (p: Product | null) => {
    void repo.updateItem(listId, { ...item, barcode: p?.code ?? null })
    onClose()
  }
  return (
    <Sheet onClose={onClose} label={t('choose_product')}>
      <h2>{t('choose_product')}</h2>
      <p className="muted small" style={{ marginTop: -6 }}>{t('choose_product_explain', item.name)}</p>
      <input className="input search" value={query} onChange={e => setQuery(e.target.value)} placeholder={t('search_products')} data-testid="product_search" autoFocus />
      <div className="option-list" style={{ marginTop: 8 }}>
        <button onClick={() => choose(null)} data-testid="product_auto">
          <Icon name={item.barcode ? 'circle' : 'check'} />
          <span className="grow"><div>{t('auto_match')}</div><div className="muted small">{t('auto_match_explain')}</div></span>
        </button>
        {results.map(p => {
          const prices = p.prices.filter((x): x is number => x != null)
          return (
            <button key={p.code} onClick={() => choose(p)} data-testid={`product_${p.code}`}>
              <Icon name={item.barcode === p.code ? 'check' : 'circle'} />
              <span className="grow">
                <div>{p.name}</div>
                <div className="muted small">{t('sold_in', p.sold, index.chains.length)}{p.weighted ? `, ${t('per_kg')}` : ''}</div>
              </span>
              <b>{price(Math.min(...prices))}</b>
            </button>
          )
        })}
        {results.length === 0 && <p className="muted">{t('no_product_found')}</p>}
      </div>
    </Sheet>
  )
}
