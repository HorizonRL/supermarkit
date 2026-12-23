import type { ShoppingList } from '../model'

/** Whether the app was just opened at its home address, so it should go on to where the user needs to be. */
export const launch = { pending: false }

export function noteLaunch() {
  launch.pending = /^#?\/?$/.test(location.hash)
}

/** A trip started longer ago than this was probably forgotten: don't open it by itself. */
export const TRIP_FRESH_MS = 12 * 60 * 60 * 1000

/** The household's list: one shared with someone, most recently used first. */
export const bestList = (lists: ShoppingList[]): ShoppingList | undefined =>
  [...lists].sort((a, b) => Number(b.memberEmails.length > 1) - Number(a.memberEmails.length > 1) || b.updatedAt - a.updatedAt)[0]

/** The list to open with: the last one used on this device, or the household's. */
export const homeList = (lists: ShoppingList[], lastListId: string | null) =>
  lists.find(l => l.id === lastListId) ?? bestList(lists)
