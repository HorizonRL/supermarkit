import { describe, expect, it } from 'vitest'
import { bestList, homeList } from '../../src/data/launch'
import type { ShoppingList } from '../../src/model'

const list = (id: string, updatedAt: number, members = 1): ShoppingList => ({
  id, name: id, emoji: '🛒', ownerId: 'u', ownerEmail: 'a@x.test', memberEmails: Array.from({ length: members }, (_, i) => `${i}@x.test`),
  memberNames: {}, itemCount: 0, activeSessionId: null, createdAt: 0, updatedAt,
})

describe('which list to open with', () => {
  const lists = [list('mine', 30), list('oldShared', 10, 2), list('shared', 20, 2)]
  it('prefers a shared list, then the most recent', () => {
    expect(bestList(lists)?.id).toBe('shared')
    expect(bestList([list('a', 1), list('b', 2)])?.id).toBe('b')
    expect(bestList([])).toBeUndefined()
  })
  it('opens the last one used here, unless it is gone', () => {
    expect(homeList(lists, 'mine')?.id).toBe('mine')
    expect(homeList(lists, 'deleted')?.id).toBe('shared')
    expect(homeList(lists, null)?.id).toBe('shared')
  })
})
