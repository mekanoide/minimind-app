import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vite-plus/test'
import { getLocalDatabase } from '../../app/services/db'
import { syncSpaceMetadata } from '../../app/services/space-metadata-sync'
import {
  loadSpaceMetaMarker,
  saveSpaceMetaMarker,
  saveSpaceRole,
  saveSpaceShare
} from '../../app/services/space-sharing'
import {
  generateSpaceDek,
  openSpaceMetadata,
  sealSpaceMetadata,
  wrapSpaceDek
} from '../../app/utils/sharing-crypto'
import type { Space } from '../../types/v6'
import { FakeSharingSupabase } from '../helpers/fakeSharingSupabase'
import { makeWrappingKey } from '../helpers/sharingTestCrypto'

const db = getLocalDatabase()
const SPACE_ID = 'space-meta-1'
const SERVER_TIME = Date.parse('2026-12-20T10:00:00.000Z')

function makeSpace(overrides: Partial<Space> = {}): Space {
  return {
    id: SPACE_ID,
    name: 'New space',
    color: 'blue',
    isDefault: true,
    position: 0,
    createdAt: SERVER_TIME,
    updatedAt: SERVER_TIME,
    deletedAt: null,
    syncedAt: null,
    ...overrides
  }
}

async function seed(options: {
  local?: Partial<Space>
  serverName?: string
  serverColor?: string
  serverUpdatedAt?: number
}) {
  const fake = new FakeSharingSupabase()
  const wrappingKey = await makeWrappingKey()
  const dek = await generateSpaceDek()
  const serverUpdatedAt = options.serverUpdatedAt ?? SERVER_TIME
  const sealed = await sealSpaceMetadata(
    dek,
    {
      name: options.serverName ?? 'New space',
      color: options.serverColor ?? 'blue'
    },
    1
  )

  await db.spaces.put(makeSpace(options.local))
  await saveSpaceShare(db, {
    spaceId: SPACE_ID,
    remoteId: SPACE_ID,
    alias: 'blue fox',
    dekEpoch: 1,
    wrappedDek: await wrapSpaceDek(dek, wrappingKey),
    invitationId: null,
    invitationToken: null,
    createdAt: SERVER_TIME,
    updatedAt: SERVER_TIME
  })
  fake.tables.set(
    'spaces',
    new Map([
      [
        SPACE_ID,
        {
          id: SPACE_ID,
          encrypted_metadata: sealed,
          dek_epoch: 1,
          updated_at: new Date(serverUpdatedAt).toISOString(),
          sharing_enabled: false
        }
      ]
    ])
  )

  return { fake, wrappingKey, dek }
}

beforeEach(async () => {
  await db.spaces.clear()
  await db.preferences.clear()
})

describe('syncSpaceMetadata', () => {
  it('pushes a newer local name and colour to the server', async () => {
    const { fake, wrappingKey, dek } = await seed({
      local: {
        name: 'Work',
        color: 'green',
        updatedAt: SERVER_TIME + 5_000
      }
    })

    const result = await syncSpaceMetadata({
      client: fake,
      database: db,
      wrappingKey
    })

    expect(result).toEqual({ pushed: 1, applied: 0, failed: [] })
    const call = fake.rpcCalls.find(
      (entry) => entry.fn === 'update_space_metadata'
    )
    expect(call?.args).toMatchObject({
      p_space_id: SPACE_ID,
      p_dek_epoch: 1,
      p_encrypted_metadata: expect.any(String)
    })
    const row = fake.tables.get('spaces')!.get(SPACE_ID) as {
      encrypted_metadata: string
    }
    expect(
      await openSpaceMetadata(dek, row.encrypted_metadata, 1)
    ).toEqual({ name: 'Work', color: 'green' })
    expect(await loadSpaceMetaMarker(db, SPACE_ID)).toEqual({
      name: 'Work',
      color: 'green'
    })

    const again = await syncSpaceMetadata({
      client: fake,
      database: db,
      wrappingKey
    })
    expect(again).toEqual({ pushed: 0, applied: 0, failed: [] })
    expect(
      fake.rpcCalls.filter((entry) => entry.fn === 'update_space_metadata')
    ).toHaveLength(1)
  })

  it('applies a remote edit when the local copy had no pending change', async () => {
    const old = { name: 'New space', color: 'blue' }
    const { fake, wrappingKey } = await seed({
      local: old,
      serverName: 'Work',
      serverColor: 'green',
      serverUpdatedAt: SERVER_TIME + 5_000
    })
    await saveSpaceMetaMarker(db, SPACE_ID, old)

    const result = await syncSpaceMetadata({
      client: fake,
      database: db,
      wrappingKey
    })

    expect(result).toEqual({ pushed: 0, applied: 1, failed: [] })
    expect(await db.spaces.get(SPACE_ID)).toMatchObject({
      name: 'Work',
      color: 'green',
      updatedAt: SERVER_TIME + 5_000
    })
    expect(await loadSpaceMetaMarker(db, SPACE_ID)).toEqual({
      name: 'Work',
      color: 'green'
    })
    expect(
      fake.rpcCalls.some((entry) => entry.fn === 'update_space_metadata')
    ).toBe(false)
  })

  it('pulls newer server metadata over a stale legacy local copy', async () => {
    const { fake, wrappingKey } = await seed({
      local: {
        name: 'New space',
        color: 'blue',
        updatedAt: SERVER_TIME - 10_000
      },
      serverName: 'Work',
      serverColor: 'green',
      serverUpdatedAt: SERVER_TIME
    })

    const result = await syncSpaceMetadata({
      client: fake,
      database: db,
      wrappingKey
    })

    expect(result).toEqual({ pushed: 0, applied: 1, failed: [] })
    expect(await db.spaces.get(SPACE_ID)).toMatchObject({
      name: 'Work',
      color: 'green'
    })
    expect(
      fake.rpcCalls.some((entry) => entry.fn === 'update_space_metadata')
    ).toBe(false)
  })

  it('pushes a local edit made after the last synced name and colour', async () => {
    const synced = { name: 'New space', color: 'blue' }
    const { fake, wrappingKey } = await seed({
      local: {
        name: 'Personal',
        color: 'red',
        updatedAt: SERVER_TIME + 1_000
      },
      serverName: synced.name,
      serverColor: synced.color,
      serverUpdatedAt: SERVER_TIME
    })
    await saveSpaceMetaMarker(db, SPACE_ID, synced)

    const result = await syncSpaceMetadata({
      client: fake,
      database: db,
      wrappingKey
    })

    expect(result).toEqual({ pushed: 1, applied: 0, failed: [] })
    expect(
      fake.rpcCalls.filter((entry) => entry.fn === 'update_space_metadata')
    ).toHaveLength(1)
  })

  it('lets the server metadata win for a shared member', async () => {
    const { fake, wrappingKey } = await seed({
      local: {
        name: 'Old local',
        color: 'blue',
        updatedAt: SERVER_TIME + 10_000
      },
      serverName: 'Work',
      serverColor: 'green',
      serverUpdatedAt: SERVER_TIME
    })
    await saveSpaceRole(db, SPACE_ID, 'member')

    const result = await syncSpaceMetadata({
      client: fake,
      database: db,
      wrappingKey
    })

    expect(result).toEqual({ pushed: 0, applied: 1, failed: [] })
    expect(await db.spaces.get(SPACE_ID)).toMatchObject({
      name: 'Work',
      color: 'green'
    })
  })
})
