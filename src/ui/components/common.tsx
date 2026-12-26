import { createContext, type KeyboardEvent as KeyDown, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { watchClose } from '../../data/back'
import { safePicture } from '../../data/images'
import { formatStopwatch, shoppingElapsedMs, stepFor } from '../../domain/session'
import { useNow } from '../../data/hooks'
import { useI18n } from '../../i18n'
import { type Category, categoryEmoji, type QtyUnit, type ShoppingSession } from '../../model'
import { Icon, type IconName } from './icons'

export function IconButton(props: {
  icon: IconName; label: string; onClick?: () => void; on?: boolean; flip?: boolean; testId?: string; disabled?: boolean
}) {
  return (
    <button
      type="button" className={`icon-btn${props.on ? ' on' : ''}${props.flip ? ' flip' : ''}`}
      aria-label={props.label} title={props.label} onClick={props.onClick} data-testid={props.testId}
      disabled={props.disabled} aria-pressed={props.on}
    >
      <Icon name={props.icon} />
    </button>
  )
}

export function TopBar(props: { title: ReactNode; subtitle?: ReactNode; back?: boolean | (() => void); actions?: ReactNode }) {
  const nav = useNavigate()
  const { t } = useI18n()
  const onBack = typeof props.back === 'function' ? props.back : () => (history.length > 1 ? nav(-1) : nav('/'))
  return (
    <header className="topbar">
      {props.back && <IconButton icon="back" label={t('back')} flip onClick={onBack} testId="back" />}
      <div className="titles" style={props.back ? undefined : { paddingInlineStart: 12 }}>
        <h1>{props.title}</h1>
        {props.subtitle && <div className="sub">{props.subtitle}</div>}
      </div>
      {props.actions}
    </header>
  )
}

/** A dropdown menu anchored to the top bar's end. */
export function Menu({ items, testId }: { items: (false | { icon?: IconName; label: string; onClick: () => void; testId?: string; danger?: boolean })[]; testId?: string }) {
  const [open, setOpen] = useState(false)
  const { t } = useI18n()
  useEscape(() => setOpen(false), open)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { if (open) box.current?.querySelector('button')?.focus({ preventScroll: true }) }, [open])
  const arrows = (e: KeyDown) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const all = [...box.current!.querySelectorAll('button')]
    all[(all.indexOf(document.activeElement as HTMLButtonElement) + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus()
  }
  return (
    <>
      <IconButton icon="more" label={t('more')} onClick={() => setOpen(true)} testId={testId} />
      {open && (
        <>
          <div className="menu-catcher" onClick={() => setOpen(false)} />
          <div className="menu" role="menu" ref={box} onKeyDown={arrows}>
            {items.filter(Boolean).map(i => i && (
              <button key={i.label} role="menuitem" className={i.danger ? 'danger' : undefined} data-testid={i.testId} onClick={() => { setOpen(false); i.onClick() }}>
                {i.icon && <Icon name={i.icon} />}
                <span>{i.label}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </>
  )
}

/** Closes what's open with Esc or Android's Back button. */
function useEscape(onClose: () => void, open = true) {
  const close = useRef(onClose)
  useEffect(() => { close.current = onClose })
  useEffect(() => {
    if (!open) return
    const stop = watchClose(() => close.current())
    if (stop) return stop
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current() }
    addEventListener('keydown', h)
    return () => removeEventListener('keydown', h)
  }, [open])
}

/**
 * Keyboard focus moves into what just opened, stays inside while it's open, and returns to where it was.
 * Spread the result on the dialog's element.
 */
function useKeepFocus() {
  const ref = useRef<HTMLDivElement>(null)
  // Read while rendering: by the time the effect runs, a field inside may have taken the focus.
  const [before] = useState(() => document.activeElement as HTMLElement | null)
  useEffect(() => {
    const el = ref.current!
    if (!el.contains(document.activeElement)) el.focus({ preventScroll: true })
    return () => {
      // Not into a text field: on a phone that would bring up the keyboard.
      if (document.activeElement === document.body && before?.isConnected && !before.matches('input, textarea')) before.focus({ preventScroll: true })
    }
  }, [before])
  const onKeyDown = (e: KeyDown) => {
    if (e.key !== 'Tab') return
    const all = [...ref.current!.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href]')].filter(x => !x.matches(':disabled') && x.offsetParent)
    const edge = e.shiftKey ? all[0] : all.at(-1)
    if (!all.length || document.activeElement === edge || document.activeElement === ref.current) {
      e.preventDefault()
      ;(e.shiftKey ? all.at(-1) : all[0])?.focus()
    }
  }
  return { ref, onKeyDown, tabIndex: -1 }
}

export function Sheet({ onClose, children, label }: { onClose: () => void; children: ReactNode; label?: string }) {
  useEscape(onClose)
  const focus = useKeepFocus()
  return (
    <div className="scrim" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="sheet" {...focus} role="dialog" aria-modal="true" aria-label={label}>{children}</div>
    </div>
  )
}

/** Wide screens: shows beside the page what a phone shows in a sheet over it. */
export function SidePanel({ onClose, children, label }: { onClose: () => void; children: ReactNode; label: string }) {
  const { t } = useI18n()
  useEscape(onClose)
  return (
    <section className="side-card" aria-label={label} data-testid="side_panel">
      <div className="side-card-head"><h2>{label}</h2><IconButton icon="close" label={t('close')} onClick={onClose} testId="close_panel" /></div>
      {children}
    </section>
  )
}

export function Dialog(props: { title: ReactNode; onClose: () => void; children?: ReactNode; actions: ReactNode; testId?: string }) {
  useEscape(props.onClose)
  const focus = useKeepFocus()
  return (
    <div className="scrim center" onClick={e => { if (e.target === e.currentTarget) props.onClose() }}>
      <div className="dialog" {...focus} role="dialog" aria-modal="true" aria-label={typeof props.title === 'string' ? props.title : undefined} data-testid={props.testId}>
        <h2>{props.title}</h2>
        {props.children}
        <div className="actions">{props.actions}</div>
      </div>
    </div>
  )
}

// ---------- Snackbar ----------
interface Snack { msg: string; action?: { label: string; run: () => void }; id: number }
const SnackContext = createContext<(msg: string, action?: Snack['action']) => void>(() => {})
export const useSnackbar = () => useContext(SnackContext)

export function SnackbarHost({ children }: { children: ReactNode }) {
  const [snack, setSnack] = useState<Snack | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  const show = useCallback((msg: string, action?: Snack['action']) => {
    clearTimeout(timer.current)
    const s = { msg, action, id: Date.now() }
    setSnack(s)
    timer.current = setTimeout(() => setSnack(c => (c?.id === s.id ? null : c)), action ? 6000 : 3000)
  }, [])
  return (
    <SnackContext.Provider value={show}>
      {children}
      {snack && (
        <div className="snackbar" role="status" aria-live="polite">
          <span className="msg">{snack.msg}</span>
          {snack.action && (
            <button data-testid="snack_action" onClick={() => { snack.action!.run(); setSnack(null) }}>{snack.action.label}</button>
          )}
        </div>
      )}
    </SnackContext.Provider>
  )
}

// ---------- Small pieces ----------
/**
 * An item's picture, or its type's emoji. With [name], a real picture can be tapped to see it full size
 * (the tap doesn't reach the row, so it never ticks or opens the item).
 */
export function ItemThumb({ picture, category, size = 48, dim, name }: { picture: string | null; category: Category; size?: number; dim?: boolean; name?: string }) {
  const src = safePicture(picture)
  const [broken, setBroken] = useState(false)
  const [open, setOpen] = useState(false)
  const { t } = useI18n()
  const shown = src && !broken
  const style = { width: size, height: size, fontSize: size * 0.45, opacity: dim ? 0.5 : 1 }
  const img = shown ? <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} /> : categoryEmoji(category)
  if (!shown || name == null) return <div className="thumb" style={style}>{img}</div>
  return (
    <>
      <button type="button" className="thumb zoomable" style={style} aria-label={t('view_picture', name)} data-testid={`thumb_${name}`}
        onClick={e => { e.stopPropagation(); setOpen(true) }} onPointerDown={e => e.stopPropagation()}>
        {img}
      </button>
      {open && <PictureViewer src={src} name={name} onClose={() => setOpen(false)} />}
    </>
  )
}

/** A picture filling the screen; tap anywhere or press Escape to close. */
export function PictureViewer({ src, name, onClose }: { src: string; name: string; onClose: () => void }) {
  const { t } = useI18n()
  useEscape(onClose)
  return createPortal(
    <div className="scrim center picture-viewer" role="dialog" aria-modal="true" aria-label={name} data-testid="picture_viewer"
      onClick={e => { e.stopPropagation(); onClose() }} onPointerDown={e => e.stopPropagation()}>
      <img src={src} alt={name} referrerPolicy="no-referrer" />
      <div className="caption">{name}</div>
      <IconButton icon="close" label={t('close')} onClick={onClose} testId="close_picture" />
    </div>,
    document.body,
  )
}

/** How long an amount stays open for changes after the last tap. */
const AMOUNT_OPEN_MS = 4000

/** An item's amount. Tapping it opens - and + in its place, which close by themselves. */
export function Amount(props: { quantity: number; unit: QtyUnit; onMinus: () => void; onPlus: () => void; testPrefix?: string }) {
  const { t, amount, short } = useI18n()
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    const timer = setTimeout(() => setOpen(false), AMOUNT_OPEN_MS)
    return () => clearTimeout(timer)
  }, [open, props.quantity])
  if (open) return <QtyStepper {...props} />
  return (
    <button type="button" className={`amount${props.unit === 'unit' && props.quantity === 1 ? ' one' : ''}`} aria-label={`${t('amount')}: ${amount(props.quantity, props.unit)}`} data-testid={`${props.testPrefix}amount`}
      onClick={e => { e.stopPropagation(); setOpen(true) }} onKeyDown={e => e.stopPropagation()}>{short(props.quantity, props.unit)}</button>
  )
}

function QtyStepper(props: { quantity: number; unit: QtyUnit; onMinus: () => void; onPlus: () => void; testPrefix?: string }) {
  const { t, short } = useI18n()
  return (
    <div className="stepper" onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
      <IconButton icon="remove" label={t('decrease')} onClick={props.onMinus} disabled={props.quantity - stepFor(props.unit) <= 0} testId={`${props.testPrefix}minus`} />
      <span className="val" data-testid={`${props.testPrefix}qty`}>{short(props.quantity, props.unit)}</span>
      <IconButton icon="add" label={t('increase')} onClick={props.onPlus} testId={`${props.testPrefix}plus`} />
    </div>
  )
}

/** A type's heading: its aisle sign. With [onToggle] it folds the section: tap to hide or show its items. */
export function CategoryHeader({ category, count, folded, onToggle }: { category: Category; count: number; folded?: boolean; onToggle?: () => void }) {
  const { t, category: label } = useI18n()
  const body = <>
    <span className="sign">{label(category)}</span>
    <span className="count">{count}</span>
  </>
  if (!onToggle) return <div className="cat-header" data-aisle={category}>{body}</div>
  return (
    <button type="button" className={`cat-header foldable${folded ? ' folded' : ''}`} onClick={onToggle} aria-expanded={!folded}
      data-aisle={category} title={t(folded ? 'show_section' : 'hide_section')} data-testid={`fold_${category}`}>
      {body}
      <Icon name="expand" className="fold-icon" />
    </button>
  )
}

/** Which sections are folded, kept per screen ([key]) for the browser session so they stay folded while you shop. */
export function useFolded(key: string) {
  const storageKey = `supermarkit.folded.${key}`
  const [folded, setFolded] = useState<Set<string>>(() => {
    try { return new Set(JSON.parse(sessionStorage.getItem(storageKey) ?? '[]') as string[]) } catch { return new Set() }
  })
  const toggle = useCallback((k: string) => setFolded(prev => {
    const next = new Set(prev)
    if (next.has(k)) next.delete(k); else next.add(k)
    try { sessionStorage.setItem(storageKey, JSON.stringify([...next])) } catch { /* private mode: folding still works */ }
    return next
  }), [storageKey])
  return [folded, toggle] as const
}

const AVATAR_COLORS = ['#0a7848', '#1768ac', '#6a35c9', '#c02a62', '#0b7489', '#3f51b5', '#97590a', '#97288f']
export function Avatar({ name, size = 28 }: { name: string; size?: number }) {
  let h = 0
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) | 0
  return (
    <span className="avatar" title={name} style={{ background: AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length], width: size, height: size, fontSize: size * 0.45 }}>
      {(name.trim()[0] ?? '?').toUpperCase()}
    </span>
  )
}

export function EmptyState({ icon, title, body, children }: { icon: IconName; title: string; body?: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <Icon name={icon} />
      <h3>{title}</h3>
      {body && <div className="muted">{body}</div>}
      {children}
    </div>
  )
}

export function SwitchRow({ title, subtitle, checked, onChange, testId }: { title: string; subtitle?: string; checked: boolean; onChange: (v: boolean) => void; testId?: string }) {
  return (
    <button type="button" className="switch-row" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} data-testid={testId}>
      <span className="grow">
        <div>{title}</div>
        {subtitle && <div className="muted small">{subtitle}</div>}
      </span>
      <span className={`switch${checked ? ' on' : ''}`} />
    </button>
  )
}

/** Live shopping-time readout; ticks every second while the trip is in the shopping state. */
export function StopwatchBadge({ session }: { session: ShoppingSession }) {
  const { t } = useI18n()
  const running = session.shoppingStartedAt != null
  const now = useNow(running)
  return (
    <span className="stopwatch" title={t('shopping_time')} data-testid="stopwatch">
      <Icon name="timer" />{formatStopwatch(shoppingElapsedMs(session, now))}
    </span>
  )
}
