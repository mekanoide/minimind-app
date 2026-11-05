import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vite-plus/test'
import { bridgeContextsToSpaces } from '../../app/services/space-bridge'
import { getLocalDatabase } from '../../app/services/db'
import type { Context } from '../../types/content'

function context(overrides: Partial<Context> & { id: string }): Context {
  return {
    id: overrides.id,
    name: 'Space',
    color: 'blue',
    position: 0,
    createdAt: 1,
    updatedAt: 1,
    deletedAt: null,
    syncedAt: null,
    ...overrides
  }
}

const db = getLocalDatabase()

beforeEach(async () => {
  await db.spaces.clear()
  await db.contexts.clear()
})

describe('bridgeContextsToSpaces', () => {
  it('creates one Space per active Context and marks the first as default', async () => {
    const result = await bridgeContextsToSpaces(db, [
      context({ id: 'ctx-a', name: 'Life', position: 0 }),
      context({ id: 'ctx-b', name: 'Work', position: 1 })
    ])

    expect(result).toEqual({ created: 2, updated: 0 })
    const spaces = (await db.spaces.toArray()).sort(
      (a, b) => a.position - b.position
    )
    expect(spaces.map((space) => [space.id, space.name])).toEqual([
      ['ctx-a', 'Life'],
      ['ctx-b', 'Work']
    ])
    expect(spaces.filter((space) => space.isDefault)).toHaveLength(1)
    expect(spaces[0].isDefault).toBe(true)
  })

  it('is idempotent and keeps a single default', async () => {
    const contexts = [context({ id: 'ctx-a' }), context({ id: 'ctx-b', position: 1 })]
    await bridgeContextsToSpaces(db, contexts)

    const unchanged = await bridgeContextsToSpaces(db, contexts)
    expect(unchanged).toEqual({ created: 0, updated: 0 })
    expect(await db.spaces.count()).toBe(2)
    expect((await db.spaces.toArray()).filter((space) => space.isDefault)).toHaveLength(1)
  })

  it('copies a newer Context name, colour and deletion state', async () => {
    await bridgeContextsToSpaces(db, [context({ id: 'ctx-a', name: 'Old' })])

    const renamed = context({
      id: 'ctx-a',
      name: 'Renamed',
      color: 'red',
      updatedAt: 5
    })
    const result = await bridgeContextsToSpaces(db, [renamed])

    expect(result).toEqual({ created: 0, updated: 1 })
    expect(await db.spaces.get('ctx-a')).toMatchObject({
      name: 'Renamed',
      color: 'red',
      deletedAt: null
    })

    const deleted = context({
      id: 'ctx-a',
      name: 'Renamed',
      color: 'red',
      updatedAt: 6,
      deletedAt: 6
    })
    await bridgeContextsToSpaces(db, [deleted])
    expect((await db.spaces.get('ctx-a'))?.deletedAt).toBe(6)
  })

  it('does not keep a Space in sync with an older Context', async () => {
    await bridgeContextsToSpaces(db, [context({ id: 'ctx-a', name: 'Fresh' })])
    await db.spaces.update('ctx-a', { name: 'Space wins', updatedAt: 10 })

    await bridgeContextsToSpaces(db, [
      context({ id: 'ctx-a', name: 'Stale', updatedAt: 2 })
    ])

    expect((await db.spaces.get('ctx-a'))?.name).toBe('Space wins')
  })

  it('skips a deleted Context that has no Space', async () => {
    const result = await bridgeContextsToSpaces(db, [
      context({ id: 'ctx-gone', deletedAt: 3 })
    ])

    expect(result).toEqual({ created: 0, updated: 0 })
    expect(await db.spaces.count()).toBe(0)
  })
})
