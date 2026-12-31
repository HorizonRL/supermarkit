import { type GroceryItem, type ShoppingList, toCategory, toUnit } from '../model'
import { normalize } from './catalog'

/** How lists and items are stored in Firestore. Shared by the app and the assistant connector (connector/). */

type Data = Record<string, unknown>
export const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
export const num = (v: unknown, d = 0): number => (typeof v === 'number' ? v : d)
export const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d)
export const strOrNull = (v: unknown): string | null => (typeof v === 'string' ? v : null)

/** Longest note kept on an item. */
export const NOTE_MAX = 500

/** The document an item is remembered under, in the user's own history. */
export const frequentKey = (name: string) => normalize(name).replace(/[/.#[\]$]/g, '_').slice(0, 100)

export function listFrom(id: string, x: Data): ShoppingList {
  const names: Record<string, string> = {}
  for (const [k, v] of Object.entries((x.memberNames as Data) ?? {})) if (typeof v === 'string') names[k] = v
  const cancelled = x.cancelledTrip as Data | undefined
  return {
    id,
    name: str(x.name),
    emoji: str(x.emoji, '🛒'),
    ownerId: str(x.ownerId),
    ownerEmail: str(x.ownerEmail),
    memberEmails: strings(x.memberEmails),
    memberNames: names,
    itemCount: Math.max(0, num(x.itemCount)),
    activeSessionId: strOrNull(x.activeSessionId),
    ...(cancelled ? { cancelledTrip: { sessionId: str(cancelled.sessionId), by: str(cancelled.by) } } : {}),
    createdAt: num(x.createdAt),
    updatedAt: num(x.updatedAt),
  }
}

export function itemFrom(id: string, x: Data): GroceryItem {
  return {
    id,
    name: str(x.name),
    category: toCategory(x.category),
    quantity: num(x.quantity, 1),
    unit: toUnit(x.unit),
    picture: strOrNull(x.picture),
    addedBy: str(x.addedBy),
    createdAt: num(x.createdAt),
    noNeed: x.noNeed === true,
    barcode: strOrNull(x.barcode),
    note: str(x.note),
  }
}

export const itemData = (i: GroceryItem) => ({
  name: i.name, nameLower: i.name.toLowerCase(), category: i.category, quantity: i.quantity, unit: i.unit,
  picture: i.picture, addedBy: i.addedBy, createdAt: i.createdAt, noNeed: i.noNeed, barcode: i.barcode, note: i.note.trim().slice(0, NOTE_MAX),
})
