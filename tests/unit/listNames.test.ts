import { expect, it } from 'vitest'
import { listNames } from '../../src/domain/listNames'
import { listFrom } from '../../src/domain/stored'

it('tells lists with the same name apart', () => {
  const list = (id: string, name: string, owner: string, createdAt: number) =>
    listFrom(id, { name, ownerId: owner, ownerEmail: `${owner}@x.com`, memberNames: { 'dana@x.com': 'Dana' }, createdAt })
  expect(listNames([list('c', 'groceries', 'me', 3), list('a', 'Groceries', 'me', 1), list('b', 'Groceries', 'dana', 2), list('d', 'Party', 'dana', 4)], 'me'))
    .toEqual({ a: 'Groceries', b: 'Groceries (Dana)', c: 'groceries (2)', d: 'Party' })
})
