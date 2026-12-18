import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { activateLocalDatabase, getLocalDatabase } from '../../app/services/db'
import { watchTableMutations } from '../../app/services/dbMutations'

const db = getLocalDatabase()

const documentRow = {
  id: 'doc-1',
  spaceId: 'space-1',
  type: 'document',
  title: 'A document',
  excerpt: '',
  status: null,
  due: null,
  priority: false,
  position: null,
  favourite: false,
  labels: [],
  createdAt: 1,
  updatedAt: 1,
  deletedAt: null,
  syncedAt: null
}

beforeEach(async () => {
  await activateLocalDatabase()
  await db.documents.clear()
  await db.space_labels.clear()
  await db.spaces.clear()
})

describe('watchTableMutations', () => {
  it('fires on create, update and delete without reading rows', async () => {
    const onMutation = vi.fn()
    const stop = watchTableMutations(
      db,
      ['documents', 'space_labels', 'spaces'],
      onMutation
    )

    await db.documents.add(documentRow as never)
    await db.documents.update('doc-1', { title: 'Renamed' })
    await db.space_labels.put({
      id: 'label-1',
      spaceId: 'space-1',
      name: 'work',
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
      syncedAt: null
    })
    await db.documents.delete('doc-1')

    expect(onMutation).toHaveBeenCalledTimes(4)

    stop()
    await db.documents.add({ ...documentRow, id: 'doc-2' } as never)
    expect(onMutation).toHaveBeenCalledTimes(4)
  })
})
