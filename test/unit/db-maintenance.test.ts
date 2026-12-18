import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vite-plus/test'
import { activateLocalDatabase, getLocalDatabase } from '../../app/services/db'
import { purgeAllObsoleteItems } from '../../app/services/dbMaintenance'

const db = getLocalDatabase()
const OLD = Date.now() - 8 * 24 * 60 * 60 * 1000

function documentRow(id: string, deletedAt: number | null, spaceId = 'space-1') {
  return {
    id,
    spaceId,
    type: 'document' as const,
    title: id,
    excerpt: '',
    status: null,
    due: null,
    priority: false,
    position: null,
    favourite: false,
    labels: [],
    createdAt: OLD,
    updatedAt: OLD,
    deletedAt,
    syncedAt: null
  }
}

beforeEach(async () => {
  await activateLocalDatabase()
  await db.documents.clear()
  await db.document_bodies.clear()
  await db.space_labels.clear()
  await db.spaces.clear()
  await db.preferences.clear()
})

describe('purgeAllObsoleteItems', () => {
  it('removes obsolete rows together with their sync markers', async () => {
    await db.spaces.put({
      id: 'space-1',
      name: 'Old Space',
      color: '01',
      isDefault: false,
      position: 0,
      createdAt: OLD,
      updatedAt: OLD,
      deletedAt: OLD,
      syncedAt: null
    })
    await db.documents.put(documentRow('doc-old', OLD))
    await db.document_bodies.put({ id: 'doc-old', body: 'old' })
    await db.documents.put(documentRow('doc-live', null, 'space-2'))
    await db.space_labels.put({
      id: 'label-old',
      spaceId: 'space-1',
      name: 'old',
      createdAt: OLD,
      updatedAt: OLD,
      deletedAt: OLD,
      syncedAt: null
    })
    await db.space_labels.put({
      id: 'label-live',
      spaceId: 'space-2',
      name: 'live',
      createdAt: OLD,
      updatedAt: OLD,
      deletedAt: null,
      syncedAt: null
    })
    await db.preferences.bulkPut([
      { key: 'doc_sync:doc-old', value: '{}' },
      { key: 'doc_client_seq:doc-old', value: '1' },
      { key: 'doc_sync:doc-live', value: '{}' },
      { key: 'label_sync:label-old', value: '{}' },
      { key: 'label_sync:label-live', value: '{}' },
      { key: 'space_share:space-1', value: '{}' },
      { key: 'space_sync:space-1', value: JSON.stringify({ pushedDeletedAt: OLD }) },
      { key: 'v6_migration_completed', value: '1' }
    ])

    await purgeAllObsoleteItems()

    expect(await db.documents.get('doc-old')).toBeUndefined()
    expect(await db.document_bodies.get('doc-old')).toBeUndefined()
    expect(await db.space_labels.get('label-old')).toBeUndefined()
    expect(await db.spaces.get('space-1')).toBeUndefined()
    expect(await db.documents.get('doc-live')).toBeDefined()
    expect(await db.space_labels.get('label-live')).toBeDefined()

    expect(await db.preferences.get('doc_sync:doc-old')).toBeUndefined()
    expect(await db.preferences.get('doc_client_seq:doc-old')).toBeUndefined()
    expect(await db.preferences.get('label_sync:label-old')).toBeUndefined()
    expect(await db.preferences.get('space_share:space-1')).toBeUndefined()
    expect(await db.preferences.get('space_sync:space-1')).toBeUndefined()
    expect(await db.preferences.get('doc_sync:doc-live')).toBeDefined()
    expect(await db.preferences.get('label_sync:label-live')).toBeDefined()
    expect(await db.preferences.get('v6_migration_completed')).toBeDefined()
  })
})
