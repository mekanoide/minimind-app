import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { getLocalDatabase } from '../../app/services/db'
import { putDocument } from '../../app/services/document-records'
import { createSpaceSync } from '../../app/services/space-sync'
import type { SpaceSyncDeps } from '../../app/services/space-sync'
import type { SharingRealtimeClient } from '../../app/services/sharing-realtime'
import { FakeSharingSupabase } from '../helpers/fakeSharingSupabase'
import { makeWrappingKey } from '../helpers/sharingTestCrypto'
import type { Document, Label } from '../../types/v6'

const db = getLocalDatabase()
const SPACE_ID = 'space-sync-pending'
const DOC_ID = 'doc-sync-pending'
const LABEL_ID = 'label-sync-pending'
const START = Date.parse('2026-12-17T10:00:00.000Z')

function makeDocument(overrides: Partial<Document> = {}): Document {
  return {
    id: DOC_ID,
    spaceId: SPACE_ID,
    type: 'document',
    title: 'Pending document',
    body: 'Body',
    status: null,
    due: null,
    priority: false,
    position: null,
    favourite: false,
    labels: [],
    createdAt: START,
    updatedAt: START,
    deletedAt: null,
    syncedAt: null,
    ...overrides
  }
}

function makeLabel(overrides: Partial<Label> = {}): Label {
  return {
    id: LABEL_ID,
    spaceId: SPACE_ID,
    name: 'pending',
    createdAt: START,
    updatedAt: START,
    deletedAt: null,
    syncedAt: null,
    ...overrides
  }
}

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

function service(
  status = { clear: vi.fn() },
  overrides: Partial<SpaceSyncDeps> = {}
) {
  const statusSink = {
    clear: status.clear,
    setSyncing: vi.fn(),
    setSynced: vi.fn(),
    markUnreadable: vi.fn(),
    setError: vi.fn(),
    setOffline: vi.fn(),
    setNeedsSubscription: vi.fn()
  }
  const deps: SpaceSyncDeps = {
    client: {} as SpaceSyncDeps['client'],
    realtime: fakeRealtime(),
    database: db,
    status: statusSink,
    getUserId: () => null,
    getHasSyncAccess: () => true,
    isAuthFlowActive: () => false,
    getCurrentSpaceId: () => undefined,
    refreshSpaces: async () => {},
    loadWrappingKey: async () => null,
    ...overrides
  }
  return { sync: createSpaceSync(deps), status: statusSink }
}

async function saveMarker(prefix: string, id: string, pushedAt: number): Promise<void> {
  const key = `${prefix}:${id}`
  await db.preferences.put(
    { key, value: JSON.stringify({ pushedAt, epoch: 1 }) },
    key
  )
}

beforeEach(async () => {
  await db.documents.clear()
  await db.document_bodies.clear()
  await db.space_labels.clear()
  await db.preferences.clear()
  await db.spaces.clear()
  await db.spaces.add({
    id: SPACE_ID,
    name: 'Pending Space',
    color: '01',
    isDefault: true,
    position: 0,
    createdAt: START,
    updatedAt: START,
    deletedAt: null,
    syncedAt: null
  })
})

afterEach(async () => {
  vi.restoreAllMocks()
})

describe('Space sync pending work', () => {
  it('counts documents and labels without a marker or newer than the last push', async () => {
    await putDocument(db, makeDocument())
    await db.space_labels.put(makeLabel())
    const { sync } = service()

    expect(await sync.pendingCount()).toBe(2)
    expect(await sync.hasPendingChanges()).toBe(true)

    await saveMarker('doc_sync', DOC_ID, START)
    await saveMarker('label_sync', LABEL_ID, START)
    expect(await sync.pendingCount()).toBe(0)
    expect(await sync.hasPendingChanges()).toBe(false)

    await putDocument(db, makeDocument({ updatedAt: START + 1000 }))
    await db.space_labels.put(makeLabel({ updatedAt: START + 1000 }))
    expect(await sync.pendingCount()).toBe(2)
  })
})

describe('Space sync lifecycle', () => {
  it('marks bootstrapping while the first pass runs and clears it on stop', async () => {
    const { sync, status } = service()

    sync.start()
    await vi.waitFor(() => expect(sync.isBootstrapping.value).toBe(false))
    expect(status.clear).toHaveBeenCalled()

    sync.stop()
    expect(sync.isSyncing.value).toBe(false)
  })

  it('reports no_session when a pass runs without a signed-in account', async () => {
    const { sync } = service()

    await expect(sync.syncAll({ announce: false })).resolves.toMatchObject({
      success: false,
      error: 'no_session'
    })
  })

  it('keeps a Free Account owned Space local and marks it as needing Sync', async () => {
    vi.stubGlobal('navigator', { onLine: true })
    const fake = new FakeSharingSupabase()
    const { sync, status } = service(
      { clear: vi.fn() },
      {
        client: fake as unknown as SpaceSyncDeps['client'],
        getUserId: () => 'user-1',
        getHasSyncAccess: () => false,
        loadWrappingKey: async () => ({}) as CryptoKey
      }
    )

    try {
      const result = await sync.syncAll({ announce: false })

      expect(result.success).toBe(true)
      expect(status.setNeedsSubscription).toHaveBeenCalledWith([SPACE_ID])
      expect(fake.rpcCalls).toEqual([])
      expect(fake.queryLog).toEqual([])
      expect(fake.selectCalls).toEqual([])
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('publishes owned Spaces once access is available after checkout', async () => {
    vi.stubGlobal('navigator', { onLine: true })
    const fake = new FakeSharingSupabase()
    const wrappingKey = await makeWrappingKey()
    fake.rpcResults.set('create_space', SPACE_ID)
    let hasAccess = false
    const { sync } = service(
      { clear: vi.fn() },
      {
        client: fake as unknown as SpaceSyncDeps['client'],
        getUserId: () => 'user-1',
        getHasSyncAccess: () => hasAccess,
        loadWrappingKey: async () => wrappingKey
      }
    )

    try {
      const before = await sync.syncAll({ announce: false })
      expect(before.success).toBe(true)
      expect(fake.rpcCalls).toEqual([])

      hasAccess = true
      const after = await sync.syncAll({ announce: false })

      expect(after.success).toBe(true)
      expect(fake.rpcCalls.some((call) => call.fn === 'create_space')).toBe(true)
      expect(await db.preferences.get(`space_share:${SPACE_ID}`)).toBeDefined()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('reports bootstrap_failed when an empty account cannot be recovered', async () => {
    vi.stubGlobal('navigator', { onLine: true })
    await db.spaces.clear()
    await db.preferences.clear()
    const { sync, status } = service(
      { clear: vi.fn() },
      {
        getUserId: () => 'user-1',
        loadWrappingKey: async () => ({}) as CryptoKey
      }
    )

    try {
      await expect(sync.syncAll({ announce: false })).resolves.toMatchObject({
        success: false,
        error: 'bootstrap_failed'
      })
      expect(status.clear).toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
