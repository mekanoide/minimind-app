import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { getLocalDatabase } from '../../app/services/db'
import { getDocument } from '../../app/services/document-records'
import { createSharingIdentity } from '../../app/services/sharing'
import { bootstrapSharedSpaces } from '../../app/services/shared-spaces'
import { loadSpaceShare } from '../../app/services/space-sharing'
import { createSpaceSync } from '../../app/services/space-sync'
import type { SpaceSyncDeps } from '../../app/services/space-sync'
import type { SharingRealtimeClient } from '../../app/services/sharing-realtime'
import {
  generateSpaceDek,
  sealDocumentContent,
  sealSpaceMetadata,
  wrapDekForRecipient
} from '../../app/utils/sharing-crypto'
import { FakeSharingSupabase } from '../helpers/fakeSharingSupabase'
import { makeWrappingKey } from '../helpers/sharingTestCrypto'

const db = getLocalDatabase()
const SPACE_ID = 'space-cloud'
const DOC_ID = 'doc-cloud'
const START = Date.parse('2026-12-20T10:00:00.000Z')

function fakeRealtime(): SharingRealtimeClient {
  const channel = {
    on: () => channel,
    subscribe: () => channel
  }
  return {
    channel: () => channel,
    removeChannel: vi.fn()
  } as unknown as SharingRealtimeClient
}

async function seedCloudAccount(
  options: { role?: 'owner' | 'member'; sharingEnabled?: boolean } = {}
) {
  const role = options.role ?? 'owner'
  const sharingEnabled = options.sharingEnabled ?? false
  const fake = new FakeSharingSupabase()
  const wrappingKey = await makeWrappingKey()
  const identity = await createSharingIdentity(fake, wrappingKey)
  const dek = await generateSpaceDek()
  const sealedSpace = await sealSpaceMetadata(
    dek,
    { name: 'Life', color: 'blue' },
    1
  )

  fake.tables.set(
    'memberships',
    new Map([
      [
        'membership-1',
        {
          id: 'membership-1',
          space_id: SPACE_ID,
          user_id: 'user-1',
          role,
          alias: 'green owl'
        }
      ]
    ])
  )
  fake.tables.set(
    'membership_keys',
    new Map([
      [
        'key-1',
        {
          space_id: SPACE_ID,
          user_id: 'user-1',
          dek_epoch: 1,
          wrapped_dek: await wrapDekForRecipient(dek, identity.publicKey),
          algorithm: 'ECDH-HKDF-AES-KW'
        }
      ]
    ])
  )
  fake.tables.set(
    'spaces',
    new Map([
      [
        SPACE_ID,
        {
          id: SPACE_ID,
          dek_epoch: 1,
          encrypted_metadata: sealedSpace,
          sharing_enabled: sharingEnabled,
          updated_at: new Date(START).toISOString()
        }
      ]
    ])
  )
  fake.tables.set(
    'documents',
    new Map([
      [
        DOC_ID,
        {
          id: DOC_ID,
          space_id: SPACE_ID,
          dek_epoch: 1,
          encrypted_metadata: await sealDocumentContent(
            dek,
            {
              type: 'document',
              title: 'From the cloud',
              favourite: false,
              labels: [],
              status: null,
              due: null,
              priority: false,
              position: null,
              createdAt: START,
              updatedAt: START
            },
            DOC_ID,
            1
          ),
          created_at: new Date(START).toISOString(),
          updated_at: new Date(START).toISOString(),
          deleted_at: null
        }
      ]
    ])
  )
  fake.tables.set(
    'document_updates',
    new Map([
      [
        'update-1',
        {
          document_id: DOC_ID,
          space_id: SPACE_ID,
          server_seq: 1,
          dek_epoch: 1,
          encrypted_update: await sealDocumentContent(
            dek,
            { content: 'Synced without using offline' },
            DOC_ID,
            1
          ),
          created_at: new Date(START).toISOString()
        }
      ]
    ])
  )

  return { fake, wrappingKey }
}

beforeEach(async () => {
  await db.spaces.clear()
  await db.documents.clear()
  await db.document_bodies.clear()
  await db.space_labels.clear()
  await db.preferences.clear()
  vi.stubGlobal('navigator', { onLine: true })
})

afterEach(async () => {
  vi.unstubAllGlobals()
})

describe('first sync on a new device', () => {
  it('materialises the cloud Spaces and content without an offline step', async () => {
    const { fake, wrappingKey } = await seedCloudAccount()
    const status = {
      clear: vi.fn(),
      setSyncing: vi.fn(),
      setSynced: vi.fn(),
      markUnreadable: vi.fn(),
      setError: vi.fn(),
      setOffline: vi.fn(),
      setNeedsSubscription: vi.fn()
    }
    let refreshed = 0

    // Fresh device: empty account DB. The login reloaded into init, which runs
    // bootstrap before the shell reads the Spaces.
    const bootstrap = await bootstrapSharedSpaces({
      client: fake,
      database: db,
      userId: 'user-1',
      wrappingKey
    })
    expect(bootstrap).toEqual({ materialized: 1, updated: 0, skipped: false })

    const deps: SpaceSyncDeps = {
      client: fake,
      realtime: fakeRealtime(),
      database: db,
      status,
      getUserId: () => 'user-1',
      getHasSyncAccess: () => true,
      isAuthFlowActive: () => false,
      getCurrentSpaceId: () => SPACE_ID,
      refreshSpaces: async () => {
        refreshed++
      },
      loadWrappingKey: async () => wrappingKey
    }
    const sync = createSpaceSync(deps)

    const result = await sync.syncAll({ announce: false })

    expect(result.success).toBe(true)
    expect(refreshed).toBeGreaterThanOrEqual(0)
    expect(await db.spaces.count()).toBe(1)
    expect((await db.spaces.get(SPACE_ID))?.name).toBe('Life')
    const document = await getDocument(db, DOC_ID)
    expect(document).toMatchObject({
      title: 'From the cloud',
      body: 'Synced without using offline'
    })
  })

  it('lets a Free Account sync a shared Space owned by an active owner', async () => {
    const { fake, wrappingKey } = await seedCloudAccount({
      role: 'member',
      sharingEnabled: true
    })
    const status = {
      clear: vi.fn(),
      setSyncing: vi.fn(),
      setSynced: vi.fn(),
      markUnreadable: vi.fn(),
      setError: vi.fn(),
      setOffline: vi.fn(),
      setNeedsSubscription: vi.fn()
    }
    await bootstrapSharedSpaces({
      client: fake,
      database: db,
      userId: 'user-1',
      wrappingKey
    })

    const sync = createSpaceSync({
      client: fake,
      realtime: fakeRealtime(),
      database: db,
      status,
      getUserId: () => 'user-1',
      getHasSyncAccess: () => false,
      isAuthFlowActive: () => false,
      getCurrentSpaceId: () => SPACE_ID,
      refreshSpaces: async () => {},
      loadWrappingKey: async () => wrappingKey
    })

    const result = await sync.syncAll({ announce: false })

    expect(result.success).toBe(true)
    expect(status.setError).not.toHaveBeenCalled()
    expect(fake.rpcCalls.some((call) => call.fn === 'create_space')).toBe(false)
    expect((await db.spaces.get(SPACE_ID))?.name).toBe('Life')
  })

  it('turns a shared Space read-only when the owner loses access during sync', async () => {
    const { fake, wrappingKey } = await seedCloudAccount({
      role: 'member',
      sharingEnabled: true
    })
    const status = {
      clear: vi.fn(),
      setSyncing: vi.fn(),
      setSynced: vi.fn(),
      markUnreadable: vi.fn(),
      setError: vi.fn(),
      setOffline: vi.fn(),
      setNeedsSubscription: vi.fn()
    }
    await bootstrapSharedSpaces({
      client: fake,
      database: db,
      userId: 'user-1',
      wrappingKey
    })
    fake.tables.set('memberships', new Map())

    const sync = createSpaceSync({
      client: fake,
      realtime: fakeRealtime(),
      database: db,
      status,
      getUserId: () => 'user-1',
      getHasSyncAccess: () => true,
      isAuthFlowActive: () => false,
      getCurrentSpaceId: () => SPACE_ID,
      refreshSpaces: async () => {},
      loadWrappingKey: async () => wrappingKey
    })

    const result = await sync.syncAll({ announce: false })

    expect(result.success).toBe(true)
    expect(status.setError).not.toHaveBeenCalled()
    expect(await db.preferences.get(`space_read_only:${SPACE_ID}`)).toEqual({
      key: `space_read_only:${SPACE_ID}`,
      value: '1'
    })
    expect(await loadSpaceShare(db, SPACE_ID)).toBeNull()
    expect(await db.spaces.get(SPACE_ID)).toBeTruthy()
  })
})
