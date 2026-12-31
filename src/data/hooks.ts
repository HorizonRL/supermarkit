import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { listNames } from '../domain/listNames'
import { mergeTripGroups } from '../domain/spending'
import type {
  AppUser, FrequentItem, GroceryItem, ShoppingList, ShoppingSession, Store, TripPart, TripRecord,
} from '../model'
import type { Connection, ShoppingRepo, Unsubscribe } from './repo'

export interface AppContextValue {
  user: AppUser
  repo: ShoppingRepo
}

export const AppContext = createContext<AppContextValue | null>(null)

export function useApp(): AppContextValue {
  const v = useContext(AppContext)
  if (!v) throw new Error('No AppContext')
  return v
}

/** Subscribes while mounted; `undefined` means still loading. */
export function useLive<T>(subscribe: ((cb: (v: T) => void) => Unsubscribe) | null, deps: unknown[]): T | undefined {
  const [value, setValue] = useState<T | undefined>(undefined)
  useEffect(() => {
    setValue(undefined)
    if (!subscribe) return
    return subscribe(setValue)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return value
}

export function useLists() {
  const { repo, user } = useApp()
  return useLive<ShoppingList[]>(cb => repo.watchLists(cb), [repo, user.uid])
}

/** What to call each list, by id, with same-named lists told apart. */
export function useListNames(lists: ShoppingList[]) {
  const { user } = useApp()
  return useMemo(() => listNames(lists, user.uid), [lists, user.uid])
}

export function useList(listId: string) {
  const { repo } = useApp()
  return useLive<ShoppingList | null>(cb => repo.watchList(listId, cb), [repo, listId])
}

export function useItems(listId: string | null) {
  const { repo } = useApp()
  return useLive<GroceryItem[]>(listId ? cb => repo.watchItems(listId, cb) : null, [repo, listId])
}

/** How many items of a list are to buy; undefined while loading. The voice inbox listens to every list's items anyway, so this costs no extra reads. */
export const useNeeded = (listId: string) => useItems(listId)?.filter(i => !i.noNeed).length

/** Keeps the screen from turning off while [on]; the browser drops the lock when the app is hidden, so it's taken again on return. */
export function useScreenOn(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let ended = false
    const take = async () => {
      if (document.visibilityState !== 'visible') return
      // Refused e.g. in battery saver: the screen just behaves as usual.
      const l = await navigator.wakeLock.request('screen').catch(() => null)
      if (ended) void l?.release()
      else lock = l
    }
    void take()
    document.addEventListener('visibilitychange', take)
    return () => { ended = true; document.removeEventListener('visibilitychange', take); void lock?.release() }
  }, [on])
}

export function useStores() {
  const { repo, user } = useApp()
  return useLive<Store[]>(cb => repo.watchStores(cb), [repo, user.uid])
}

export function useFrequent() {
  const { repo, user } = useApp()
  return useLive<FrequentItem[]>(cb => repo.watchFrequent(cb), [repo, user.uid])
}

export function useHistory(listId: string) {
  const { repo } = useApp()
  return useLive<ShoppingSession[]>(cb => repo.watchHistory(listId, cb), [repo, listId])
}

export function useSession(part: TripPart | null) {
  const { repo } = useApp()
  return useLive<ShoppingSession | null>(part ? cb => repo.watchSession(part, cb) : null, [repo, part?.listId, part?.sessionId])
}

/** Live state of one list's part of a trip. */
export interface LiveTripPart {
  part: TripPart
  list: ShoppingList | null | undefined
  session: ShoppingSession | null | undefined
  items: GroceryItem[] | undefined
}

/**
 * Everything about a trip, starting from any one of its parts: the other parts come from the
 * session's `group`. Parts on lists this user can't open simply never load and are left out.
 */
export function useTrip(entry: TripPart) {
  const { repo } = useApp()
  const first = useSession(entry)
  const groupKey = first?.group.map(p => `${p.listId}/${p.sessionId}`).join(',') ?? ''
  const parts: TripPart[] = useMemo(
    () => (first && first.group.length > 1 ? first.group : [entry]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [groupKey, entry.listId, entry.sessionId, !!first],
  )
  const [state, setState] = useState<Record<string, Partial<Omit<LiveTripPart, 'part'>>>>({})

  useEffect(() => {
    setState({})
    const subs: Unsubscribe[] = []
    for (const p of parts) {
      const k = `${p.listId}/${p.sessionId}`
      const patch = (v: Partial<Omit<LiveTripPart, 'part'>>) =>
        setState(s => ({ ...s, [k]: { ...s[k], ...v } }))
      subs.push(repo.watchList(p.listId, list => patch({ list })))
      subs.push(repo.watchSession(p, session => patch({ session })))
      subs.push(repo.watchItems(p.listId, items => patch({ items })))
    }
    return () => subs.forEach(u => u())
  }, [repo, parts])

  const live: LiveTripPart[] = parts.map(p => {
    const v = state[`${p.listId}/${p.sessionId}`] ?? {}
    return { part: p, list: v.list, session: v.session, items: v.items }
  })
  return { entrySession: first, parts: live }
}

/**
 * Finished trips of every list the user is a member of, newest first, with multi-list trips merged.
 * Built from the per-list history listeners, so it follows the same security rules.
 */
export function useAllTrips(): TripRecord[] | undefined {
  const { repo } = useApp()
  const lists = useLists()
  const key = lists?.map(l => `${l.id}|${l.name}|${l.emoji}`).join(',')
  const [byList, setByList] = useState<Record<string, ShoppingSession[]>>({})

  useEffect(() => {
    if (!lists) return
    setByList({})
    const subs = lists.map(l => repo.watchHistory(l.id, h => setByList(s => ({ ...s, [l.id]: h }))))
    return () => subs.forEach(u => u())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo, key])

  return useMemo(() => {
    // Until every list has answered, "no trips" can't be told from "still loading".
    if (!lists || lists.some(l => !byList[l.id])) return undefined
    const records = lists.flatMap(l =>
      (byList[l.id] ?? []).map(session => ({ session, listId: l.id, listName: l.name, listEmoji: l.emoji })),
    )
    return mergeTripGroups(records)
  }, [lists, byList])
}

export function useVoiceListId() {
  const { repo, user } = useApp()
  return useLive<string | null>(cb => repo.watchVoiceListId(cb), [repo, user.uid])
}

const WIDE = '(min-width: 1000px)'

/** Whether the window has room for the desktop layout: a sidebar, columns and side panels. */
export function useWide(): boolean {
  const [wide, setWide] = useState(() => matchMedia(WIDE).matches)
  useEffect(() => {
    const m = matchMedia(WIDE)
    const h = () => setWide(m.matches)
    h()
    m.addEventListener('change', h)
    return () => m.removeEventListener('change', h)
  }, [])
  return wide
}

/** AI assistants I let into my lists. */
export function useConnections() {
  const { repo, user } = useApp()
  return useLive<Connection[]>(cb => repo.watchConnections(cb), [repo, user.uid])
}

/** Re-renders every [ms] while [active]; returns the current time. */
export function useNow(active: boolean, ms = 1000): number {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!active) return
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [active, ms])
  return active ? now : Date.now()
}
