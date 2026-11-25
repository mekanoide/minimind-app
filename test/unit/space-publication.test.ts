import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vite-plus/test'
import { getLocalDatabase } from '../../app/services/db'
import { createSharingIdentity } from '../../app/services/sharing'
import { loadSpaceShare } from '../../app/services/space-sharing'
import {
  publishedSpaceIds,
  publishLocalSpaces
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
      wrappingKey
    })

    expect(result).toEqual({ published: 2, existing: 0, failed: [] })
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
      wrappingKey
    })
    const second = await publishLocalSpaces({
      client: fake,
      database: db,
      userId: 'user-1',
      wrappingKey
    })

    expect(second).toEqual({ published: 0, existing: 1, failed: [] })
    expect(
      fake.rpcCalls.filter((call) => call.fn === 'create_space')
    ).toHaveLength(1)
  })

  it('reports a failed Space and retries it on the next pass', async () => {
    const { fake, wrappingKey } = await context()
    fake.rpcErrors.set('create_space', 'network_down')
    await db.spaces.put(makeSpace())

    const failed = await publishLocalSpaces({
      client: fake,
      database: db,
      userId: 'user-1',
      wrappingKey
    })
    expect(failed).toEqual({ published: 0, existing: 0, failed: [SPACE_ID] })
    expect(await loadSpaceShare(db, SPACE_ID)).toBeNull()

    fake.rpcErrors.delete('create_space')
    const retry = await publishLocalSpaces({
      client: fake,
      database: db,
      userId: 'user-1',
      wrappingKey
    })
    expect(retry).toEqual({ published: 1, existing: 0, failed: [] })
  })
})
