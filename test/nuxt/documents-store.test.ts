import { beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { createPinia, setActivePinia } from 'pinia'
import type { SpaceKind } from '../../app/stores/contexts'

/**
 * The store talks to Dexie through `db` and to the active Space through the
 * contexts store. Both are replaced so these cases describe the Document rules
 * without an IndexedDB.
 */
const state = vi.hoisted(() => ({
  rows: new Map<string, Record<string, unknown>>(),
  spaceKind: ((_id: string) => 'owner') as (id: string) => SpaceKind
}))

vi.mock('../../app/services/dbLiveQuery', () => ({
  dbLiveQuery: () => ({
    subscribe: () => ({ unsubscribe: () => {} })
  })
}))

vi.mock('../../app/services/db', () => ({
  db: {
    documents: {
      get: async (id: string) => state.rows.get(id),
      put: async (row: Record<string, unknown>) => {
        state.rows.set(String(row.id), row)
        return row.id
      }
    }
  }
}))

vi.mock('../../app/stores/contexts', () => ({
  useContextsStore: () => ({
    currentContext: { id: 'space-1' },
    spaceKind: (id: string) => state.spaceKind(id)
  })
}))

import { useDocumentsStore } from '../../app/stores/documents'

beforeEach(() => {
  state.rows.clear()
  state.spaceKind = () => 'owner'
  setActivePinia(createPinia())
})

describe('useDocumentsStore', () => {
  it('creates a Document in the active Space with the optional fields empty', async () => {
    const store = useDocumentsStore()

    const created = await store.createDocument({ body: 'Comprar pan' })

    expect(created).toMatchObject({
      spaceId: 'space-1',
      title: '',
      body: 'Comprar pan',
      favourite: false,
      labels: [],
      deletedAt: null,
      syncedAt: null
    })
    expect(state.rows.get(created!.id)).toEqual(created)
  })

  it('does not create a Document in a read-only Space', async () => {
    state.spaceKind = () => 'read_only'
    const store = useDocumentsStore()

    expect(await store.createDocument({ body: 'Comprar pan' })).toBeNull()
    expect(state.rows.size).toBe(0)
  })

  it('merges updates and keeps the immutable fields', async () => {
    const store = useDocumentsStore()
    const created = await store.createDocument({ body: 'Comprar pan' })

    const updated = await store.updateDocument(created!.id, {
      title: 'Lista',
      body: 'Comprar pan y leche'
    })

    expect(updated).toMatchObject({
      id: created!.id,
      createdAt: created!.createdAt,
      title: 'Lista',
      body: 'Comprar pan y leche',
      deletedAt: null
    })
    expect(await store.getById(created!.id)).toEqual(updated)
  })

  it('refuses to update a Document in a read-only Space', async () => {
    const store = useDocumentsStore()
    const created = await store.createDocument({ body: 'Comprar pan' })
    state.spaceKind = () => 'read_only'

    expect(await store.updateDocument(created!.id, { title: 'Lista' })).toBeNull()
    expect((await store.getById(created!.id))?.title).toBe('')
  })

  it('soft deletes and restores', async () => {
    const store = useDocumentsStore()
    const created = await store.createDocument({ body: 'Comprar pan' })

    expect(await store.removeDocument(created!.id)).toBe(true)
    const deleted = await store.getById(created!.id)
    expect(deleted?.deletedAt).not.toBeNull()

    expect(await store.restoreDocument(created!.id)).toBe(true)
    expect((await store.getById(created!.id))?.deletedAt).toBeNull()
  })

  it('toggles the favourite flag', async () => {
    const store = useDocumentsStore()
    const created = await store.createDocument({ body: 'Comprar pan' })

    await store.toggleFavourite(created!.id)
    expect((await store.getById(created!.id))?.favourite).toBe(true)

    await store.toggleFavourite(created!.id)
    expect((await store.getById(created!.id))?.favourite).toBe(false)
  })
})
