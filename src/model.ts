/** Grocery types. The key is what's persisted; labels are localized in the UI. Order = default aisle order. */
export const CATEGORIES = [
  ['produce', '🥦'],
  ['dairy', '🥛'],
  ['meat', '🥩'],
  ['bakery', '🍞'],
  ['pantry', '🥫'],
  ['spices', '🧂'],
  ['frozen', '🧊'],
  ['drinks', '🥤'],
  ['snacks', '🍫'],
  ['breakfast', '🥣'],
  ['household', '🧽'],
  ['personal', '🧴'],
  ['baby', '🍼'],
  ['pets', '🐾'],
  ['other', '🛒'],
] as const

export type Category = (typeof CATEGORIES)[number][0]
export const CATEGORY_KEYS: Category[] = CATEGORIES.map(c => c[0])
export const DEFAULT_ORDER: string[] = [...CATEGORY_KEYS]
const EMOJI = Object.fromEntries(CATEGORIES) as Record<Category, string>

export const categoryEmoji = (c: Category) => EMOJI[c]
export const toCategory = (key: unknown): Category =>
  CATEGORY_KEYS.includes(key as Category) ? (key as Category) : 'other'

export const UNITS = ['unit', 'kg', 'g', 'l', 'ml', 'pack'] as const
export type QtyUnit = (typeof UNITS)[number]
export const toUnit = (key: unknown): QtyUnit => (UNITS.includes(key as QtyUnit) ? (key as QtyUnit) : 'unit')

/** One entry in a list. */
export interface GroceryItem {
  id: string
  name: string
  category: Category
  quantity: number
  unit: QtyUnit
  /** http(s) URL or a `data:image/jpeg;base64,...` URI for uploaded photos. */
  picture: string | null
  addedBy: string
  createdAt: number
  /** Kept on the list but not needed this time: hidden while shopping, grayed out in the editor. */
  noNeed: boolean
  /** The exact product (barcode) chosen for price comparison; null = matched automatically by name. */
  barcode: string | null
  /** Optional free text that helps the shopper pick the right thing ("Tnuva 3%, the blue carton"). */
  note: string
}

export function newItem(partial: Partial<GroceryItem> & { name: string }): GroceryItem {
  return {
    id: '', category: 'other', quantity: 1, unit: 'unit', picture: null, addedBy: '', createdAt: 0, noNeed: false, barcode: null, note: '',
    ...partial,
  }
}

export interface ShoppingList {
  id: string
  name: string
  emoji: string
  ownerId: string
  ownerEmail: string
  memberEmails: string[]
  memberNames: Record<string, string>
  itemCount: number
  activeSessionId: string | null
  /** The last trip that was cancelled, and by whom, to tell whoever was following it. */
  cancelledTrip?: { sessionId: string; by: string }
  createdAt: number
  updatedAt: number
}

export type SessionState = 'PREPARE' | 'SHOPPING' | 'FINISHED'
export type ItemState = 'NOT_PICKED' | 'PICKED' | 'NOT_FOUND'

/** A list's part of a trip; a trip over several lists has one session per list, linked by [group]. */
export interface TripPart {
  listId: string
  sessionId: string
}

export interface ShoppingSession {
  id: string
  listId: string
  state: SessionState
  storeId: string | null
  storeName: string | null
  categoryOrder: string[]
  itemStates: Record<string, ItemState>
  /** Picked less than the list asked for ("took 4 of 5"): itemId -> amount taken. */
  pickedQty: Record<string, number>
  /** When each item was picked: itemId -> time. Teaches the store the order items are found in. */
  pickedAt: Record<string, number>
  /** The store's remembered item order when the trip started (see Store.itemOrder). */
  itemOrder: Record<string, number>
  startedBy: string
  startedByName: string
  /** Who last moved the trip on or back, when that wasn't the shopper. */
  movedByName: string | null
  startedAt: number
  finishedAt: number | null
  price: number | null
  pickedCount: number
  notFoundCount: number
  totalCount: number
  /** When the current shopping stretch began; null while not shopping. */
  shoppingStartedAt: number | null
  /** Shopping time from earlier stretches. */
  shoppingElapsedMs: number
  /** All parts of a multi-list trip (including this one); empty for a single-list trip. */
  group: TripPart[]
}

export const stateOf = (s: ShoppingSession, itemId: string): ItemState => s.itemStates[itemId] ?? 'NOT_PICKED'

/** A finished trip together with the list(s) it belongs to. */
export interface TripRecord {
  session: ShoppingSession
  listId: string
  listName: string
  listEmoji: string
}

export interface InboxEntry {
  id: string
  text: string
  source: string
  createdAt: number
}

/** A store is an ordering of grocery types, matching the aisles of a real shop. */
export interface Store {
  id: string
  name: string
  categoryOrder: string[]
  /** Learned from trips: where items usually are, used to order items within each type. */
  itemOrder: Record<string, number>
}

export interface AppUser {
  uid: string
  email: string
  displayName: string
  photoUrl: string | null
}

/** Remembered item the user added before; powers smart suggestions. */
export interface FrequentItem {
  name: string
  category: Category
  unit: QtyUnit
  picture: string | null
  count: number
}

export type ThemeMode = 'system' | 'light' | 'dark'
export type Language = 'en' | 'he'

export interface AppSettings {
  theme: ThemeMode
  language: Language
  showStopwatch: boolean
  /** Items picked per minute, shown during a trip. */
  showPace: boolean
  /** The store of the last trip; the next one starts there. */
  lastStoreId: string | null
  /** The list last opened on this device; the app opens on it. */
  lastListId: string | null
  /** What finishing a trip does to bought items; remembered from the last trip. */
  finishMode: 'noNeed' | 'remove' | 'keep'
  /** The one-time tip about swiping items has been dismissed. */
  swipeTipSeen: boolean
  /** The same for swiping while shopping, where the directions mean something else. */
  tripSwipeTipSeen: boolean
  /** Publish what was bought on each finished trip, so linked apps (e.g. Diners) can offer to stock it. */
  shareReceipts: boolean
  /** The one-time question about sharing with Diners, asked after the first finished trip. */
  dinersOffer: 'none' | 'due' | 'answered'
}

export const normalizeEmail = (email: string) => email.trim().toLowerCase()
export const isValidEmail = (email: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())
