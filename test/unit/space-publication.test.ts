import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vite-plus/test'
import { getLocalDatabase } from '../../app/services/db'
import { createSharingIdentity } from '../../app/services/sharing'
import {
  loadSpaceShare,
  loadSpaceSyncMarker
} from '../../app/services/space-sharing'
import {
  publishedSpaceIds,
  publishLocalSpaces,
  pullSpaceTombstones
} from '../../app/services/space-publication'
import type { Space } from '../../types/v6'
import { FakeSharingSupabase } from '../helpers/fakeSharingSupabase'
import { makeWrappingKey } from '../helpers/sharingTestCrypto'

const db = getLocalDatabase()
const SPACE_ID = 'space-1'
const OTHER_ID = 'space-2'
const START = Date.parse('2026-11-07T10:00:00.000Z')

function makeSpace(overrides: Partial<Space> = {}): Space {
  return {
    id: SPACE_ID,
    name: 'Life',
    color: 'blue',
    isDefault: true,
    position: 0,
    createdAt: START,
    updatedAt: START,
    deletedAt: null,
    syncedAt: null,
    ...overrides
  }
}

async function context(): Promise<{
  fake: FakeSharingSupabase
  wrappingKey: CryptoKey
}> {
  const fake = new FakeSharingSupabase()
  const wrappingKey = await makeWrappingKey()
  await createSharingIdentity(fake, wrappingKey)
  return { fake, wrappingKey }
}

beforeEach(async () => {
  await db.spaces.clear()
  await db.preferences.clear()
})

describe('publishLocalSpaces', () => {
  it('skips publication entirely for a Free Account', async () => {
    const { fake, wrappingKey } = await context()
    await db.spaces.put(makeSpace())

    const result = await publishLocalSpaces({
      client: fake,
      database: db,
      userId: 'user-1',
      wrappingKey,
      hasSyncAccess: false
    })

    expect(result).toEqual({
      published: 0,
      existing: 0,
      updated: 0,
      failed: []
    })
    expect(fake.rpcCalls.some((call) => call.fn === 'create_space')).toBe(false)
    expect(fake.rpcCalls.some((call) => call.fn === 'set_space_deleted')).toBe(false)
    expect(await loadSpaceShare(db, SPACE_ID)).toBeNull()
  })

  it('publishes every active Space without marking it shared', async () => {
    const { fake, wrappingKey } = await context()
    await db.spaces.bulkPut([
      makeSpace(),
      makeSpace({ id: OTHER_ID, name: 'Work', isDefault: false, position: 1 }),
      makeSpace({ id: 'deleted', deletedAt: Date.now(), position: 2 })
    ])

    const result = await publishLocalSpaces({
      client: fake,
      database: db,
      userId: 'user-1',
      wrappingKey,
      hasSyncAccess: true
    })

    expect(result).toEqual({
      published: 2,
      existing: 0,
      updated: 0,
      failed: []
    })
    const created = fake.rpcCalls
      .filter((call) => call.fn === 'create_space')
      .map((call) => (call.args as { p_space_id: string }).p_space_id)
    expect(created).toEqual([SPACE_ID, OTHER_ID])

    // Personal Spaces keep their content local to the owner: no role marker.
    expect(await db.preferences.get(`space_role:${SPACE_ID}`)).toBeUndefined()
    expect(await db.preferences.get(`space_role:${OTHER_ID}`)).toBeUndefined()
    expect(await loadSpaceShare(db, SPACE_ID)).toMatchObject({
      spaceId: SPACE_ID,
      remoteId: SPACE_ID,
      dekEpoch: 1
    })
    expect((await publishedSpaceIds(db)).sort()).toEqual([SPACE_ID, OTHER_ID])
  })

  it('is idempotent and does not create the Space twice', async () => {
    const { fake, wrappingKey } = await context()
    await db.spaces.put(makeSpace())

    await publishLocalSpaces({
      client: fake,
      database: db,
      userId: 'user-1',
      wrappingKey,
      hasSyncAccess: true
    })
    const second = await publishLocalSpaces({
      client: fake,
      database: db,
      userId: 'user-1',
      wrappingKey,
      hasSyncAccess: true
    })

    expect(second).toEqual({
      published: 0,
      existing: 1,
      updated: 0,
      failed: []
    })
    expect(
      fake.rpcCalls.filter((call) => call.fn === 'create_space')
    ).toHaveLength(1)
  })

  it('publishes the tombstone and clears it when the delete is undone', async () => {
    const { fake, wrappingKey } = await context()
    await db.spaces.put(makeSpace())
    await publishLocalSpaces({
      client: fake,
      database: db,
      userId: 'user-1',
      wrappingKey,
      hasSyncAccess: true
    })

    const deletedAt = Date.now()
    await db.spaces.update(SPACE_ID, { deletedAt, updatedAt: deletedAt })

    const deleted = await publishLocalSpaces({
      client: fake,
      database: db,
      userId: 'user-1',
      wrappingKey,
      hasSyncAccess: true
    })
    expect(deleted.updated).toBe(1)
    expect(fake.rpcCalls.at(-1)).toEqual({
      fn: 'set_space_deleted',
      args: {
        p_space_id: SPACE_ID,
        p_deleted_at: new Date(deletedAt).toISOString()
      }
    })
    expect(await loadSpaceSyncMarker(db, SPACE_ID)).toEqual({
      pushedDeletedAt: deletedAt
    })

    // The marker makes the next pass a no-op instead of a repeated write.
    const again = await publishLocalSpaces({
      client: fake,
      database: db,
      userId: 'user-1',
      wrappingKey,
      hasSyncAccess: true
    })
    expect(again.updated).toBe(0)
    expect(
      fake.rpcCalls.filter((call) => call.fn === 'set_space_deleted')
    ).toHaveLength(1)

    await db.spaces.update(SPACE_ID, { deletedAt: null, updatedAt: Date.now() })
    const restored = await publishLocalSpaces({
      client: fake,
      database: db,
      userId: 'user-1',
      wrappingKey,
      hasSyncAccess: true
    })
    expect(restored.updated).toBe(1)
    expect(fake.rpcCalls.at(-1)).toEqual({
      fn: 'set_space_deleted',
      args: { p_space_id: SPACE_ID, p_deleted_at: null }
    })
    expect(await loadSpaceSyncMarker(db, SPACE_ID)).toEqual({
      pushedDeletedAt: null
    })
  })

  it('reports a failed Space and retries it on the next pass', async () => {
    const { fake, wrappingKey } = await context()
    fake.rpcErrors.set('create_space', 'network_down')
    await db.spaces.put(makeSpace())

    const failed = await publishLocalSpaces({
      client: fake,
      database: db,
      userId: 'user-1',
      wrappingKey,
      hasSyncAccess: true
    })
    expect(failed).toEqual({
      published: 0,
      existing: 0,
      updated: 0,
      failed: [SPACE_ID]
    })
    expect(await loadSpaceShare(db, SPACE_ID)).toBeNull()

    fake.rpcErrors.delete('create_space')
    const retry = await publishLocalSpaces({
      client: fake,
      database: db,
      userId: 'user-1',
      wrappingKey,
      hasSyncAccess: true
    })
    expect(retry).toEqual({
      published: 1,
      existing: 0,
      updated: 0,
      failed: []
    })
  })
})

describe('pullSpaceTombstones', () => {
  function remoteSpace(deletedAt: number | null) {
    return {
      id: SPACE_ID,
      encrypted_metadata: 'sealed',
      dek_epoch: 1,
      deleted_at: deletedAt === null ? null : new Date(deletedAt).toISOString()
    }
  }

  it('applies a remote tombstone and clears it when the owner undoes it', async () => {
    const { fake, wrappingKey } = await context()
    await db.spaces.put(makeSpace())
    await publishLocalSpaces({
      client: fake,
      database: db,
      userId: 'user-1',
      wrappingKey,
      hasSyncAccess: true
    })

    const deletedAt = Date.parse('2026-11-27T10:00:00.000Z')
    fake.tables.set('spaces', new Map([[SPACE_ID, remoteSpace(deletedAt)]]))

    expect(await pullSpaceTombstones({ client: fake, database: db })).toBe(1)
    expect((await db.spaces.get(SPACE_ID))?.deletedAt).toBe(deletedAt)
    expect(await loadSpaceSyncMarker(db, SPACE_ID)).toEqual({
      pushedDeletedAt: deletedAt
    })

    fake.tables.set('spaces', new Map([[SPACE_ID, remoteSpace(null)]]))
    expect(await pullSpaceTombstones({ client: fake, database: db })).toBe(1)
    expect((await db.spaces.get(SPACE_ID))?.deletedAt).toBeNull()
  })

  it('keeps an undo queued while the server still has the tombstone', async () => {
    const { fake, wrappingKey } = await context()
    await db.spaces.put(makeSpace())
    await publishLocalSpaces({
      client: fake,
      database: db,
      userId: 'user-1',
      wrappingKey,
      hasSyncAccess: true
    })

    const deletedAt = Date.now()
    await db.spaces.update(SPACE_ID, { deletedAt, updatedAt: deletedAt })
    await publishLocalSpaces({
      client: fake,
      database: db,
      userId: 'user-1',
      wrappingKey,
      hasSyncAccess: true
    })
    fake.tables.set('spaces', new Map([[SPACE_ID, remoteSpace(deletedAt)]]))

    // The undo runs before its own push: the pull must not re-apply the
    // tombstone the server still holds.
    await db.spaces.update(SPACE_ID, { deletedAt: null, updatedAt: Date.now() })
    expect(await pullSpaceTombstones({ client: fake, database: db })).toBe(0)
    expect((await db.spaces.get(SPACE_ID))?.deletedAt).toBeNull()

    const restored = await publishLocalSpaces({
      client: fake,
      database: db,
      userId: 'user-1',
      wrappingKey,
      hasSyncAccess: true
    })
    expect(restored.updated).toBe(1)
    expect(fake.rpcCalls.at(-1)).toEqual({
      fn: 'set_space_deleted',
      args: { p_space_id: SPACE_ID, p_deleted_at: null }
    })
  })

  it('keeps a local delete that has not reached the server yet', async () => {
    const { fake, wrappingKey } = await context()
    await db.spaces.put(makeSpace())
    await publishLocalSpaces({
      client: fake,
      database: db,
      userId: 'user-1',
      wrappingKey,
      hasSyncAccess: true
    })

    const deletedAt = Date.now()
    await db.spaces.update(SPACE_ID, { deletedAt, updatedAt: deletedAt })
    fake.tables.set('spaces', new Map([[SPACE_ID, remoteSpace(null)]]))

    expect(await pullSpaceTombstones({ client: fake, database: db })).toBe(0)
    expect((await db.spaces.get(SPACE_ID))?.deletedAt).toBe(deletedAt)
  })
})
