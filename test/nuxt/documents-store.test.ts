import { beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { createPinia, setActivePinia } from 'pinia'
import { reactive } from 'vue'
import type { SpaceKind } from '../../app/stores/spaces'

/**
 * The store talks to Dexie through `db` and to the active Space through the
 * contexts store. Both are replaced so these cases describe the Document rules
 * without an IndexedDB.
 */
const state = vi.hoisted(() => ({
  rows: new Map<string, Record<string, unknown>>(),
  bodies: new Map<string, string>(),
  spaceKind: ((_id: string) => 'owner') as (id: string) => SpaceKind
}))

vi.mock('../../app/services/dbLiveQuery', () => ({
  dbLiveQuery: () => ({
    subscribe: () => ({ unsubscribe: () => {} })
  })
}))

vi.mock('../../app/services/db', () => {
  const putSummary = async (row: Record<string, unknown>) => {
    // IndexedDB structured-clones every value; a Vue proxy throws here.
    const stored = structuredClone(row)
    state.rows.set(String(stored.id), stored)
    return stored.id
  }
  const putBody = async (row: { id: string; body: string }) => {
    state.bodies.set(row.id, row.body)
  }
  const summary = (row: Record<string, unknown>) => {
    const { body: _body, ...rest } = row
    return rest
  }

  return {
    db: {
      documents: {
        get: async (id: string) => state.rows.get(id),
        put: putSummary,
        bulkGet: async (ids: string[]) => ids.map((id) => state.rows.get(id)),
        bulkPut: async (rows: Record<string, unknown>[]) => {
          for (const row of rows) await putSummary(summary(row))
        },
        bulkUpdate: async (
          changes: Array<{ key: string; changes: Record<string, unknown> }>
        ) => {
          for (const { key, changes: patch } of changes) {
            const row = state.rows.get(key)
            if (row) state.rows.set(key, structuredClone({ ...row, ...patch }))
          }
        }
      },
      document_bodies: {
        get: async (id: string) => {
          const body = state.bodies.get(id)
          return body === undefined ? undefined : { id, body }
        },
        put: putBody,
        bulkGet: async (ids: string[]) =>
          ids.map((id) => {
            const body = state.bodies.get(id)
            return body === undefined ? undefined : { id, body }
          }),
        bulkPut: async (rows: Array<{ id: string; body: string }>) => {
          for (const row of rows) await putBody(row)
        }
      },
      transaction: async (
        _mode: string,
        ...args: unknown[]
      ): Promise<unknown> => {
        const callback = args.at(-1) as () => Promise<unknown>
        return callback()
      }
    }
  }
})

vi.mock('../../app/stores/spaces', () => ({
  useSpacesStore: () => ({
    currentSpace: { id: 'space-1' },
    spaceKind: (id: string) => state.spaceKind(id)
  })
}))

import { useDocumentsStore } from '../../app/stores/documents'

beforeEach(() => {
  state.rows.clear()
  state.bodies.clear()
  state.spaceKind = () => 'owner'
  setActivePinia(createPinia())
})

describe('useDocumentsStore', () => {
  it('creates a Document in the active Space with the optional fields empty', async () => {
    const store = useDocumentsStore()

    const created = await store.createDocument({ body: 'Comprar pan' })

    expect(created).toMatchObject({
      spaceId: 'space-1',
      type: 'document',
      title: '',
      body: 'Comprar pan',
      status: null,
      due: null,
      priority: null,
      position: null,
      favourite: false,
      labels: [],
      deletedAt: null,
      syncedAt: null
    })
    expect(state.rows.get(created!.id)).toMatchObject({
      title: '',
      excerpt: 'Comprar pan'
    })
    expect(state.rows.get(created!.id)).not.toHaveProperty('body')
    expect(state.bodies.get(created!.id)).toBe('Comprar pan')
  })

  it('creates a Task with its task metadata and drops it from other types', async () => {
    const store = useDocumentsStore()

    const task = await store.createDocument({
      type: 'task',
      title: 'Ship it',
      status: 'doing',
      priority: 'high',
      due: 1_000,
      position: 2
    })
    const idea = await store.createDocument({ type: 'task', title: 'Maybe' })
    const journal = await store.createDocument({
      type: 'journal',
      body: 'Dear diary',
      status: 'doing',
      priority: 'high',
      due: 1_000,
      position: 2
    })

    expect(task).toMatchObject({
      type: 'task',
      status: 'doing',
      priority: 'high',
      due: 1_000,
      position: 2
    })
    expect(idea).toMatchObject({ type: 'task', status: 'idea' })
    expect(journal).toMatchObject({
      type: 'journal',
      status: null,
      priority: null,
      due: null,
      position: null
    })
  })

  it('clamps journal bodies to the journal content limit', async () => {
    const store = useDocumentsStore()
    const tooLong = 'a'.repeat(2000 + 100)

    const created = await store.createDocument({
      type: 'journal',
      body: tooLong
    })
    expect(created?.body).toHaveLength(2000)

    const updated = await store.updateDocument(created!.id, { body: tooLong })
    expect(updated?.body).toHaveLength(2000)

    const document = await store.createDocument({
      type: 'document',
      body: tooLong
    })
    expect(document?.body).toHaveLength(2100)
  })

  it('does not accept task metadata when updating a non-task Document', async () => {
    const store = useDocumentsStore()
    const created = await store.createDocument({ type: 'document', title: 'Note' })

    const updated = await store.updateDocument(created!.id, {
      title: 'Renamed',
      status: 'doing',
      priority: 'high',
      due: 1_000,
      position: 2
    })

    expect(updated).toMatchObject({
      type: 'document',
      title: 'Renamed',
      status: null,
      priority: null,
      due: null,
      position: null
    })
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
    expect(await store.getById(created!.id)).toMatchObject({
      id: created!.id,
      createdAt: created!.createdAt,
      title: 'Lista',
      body: 'Comprar pan y leche',
      excerpt: 'Comprar pan y leche',
      deletedAt: null
    })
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

  it('sets the favourite flag on a selection', async () => {
    const store = useDocumentsStore()
    const first = await store.createDocument({ body: 'One' })
    const second = await store.createDocument({ body: 'Two' })

    await store.setFavouriteMany([first!.id, second!.id], true)

    expect((await store.getById(first!.id))?.favourite).toBe(true)
    expect((await store.getById(second!.id))?.favourite).toBe(true)
  })

  it('soft deletes and restores a selection', async () => {
    const store = useDocumentsStore()
    const first = await store.createDocument({ body: 'One' })
    const second = await store.createDocument({ body: 'Two' })

    expect(await store.removeDocuments([first!.id, second!.id])).toEqual([
      first!.id,
      second!.id
    ])
    expect((await store.getById(first!.id))?.deletedAt).not.toBeNull()

    await store.restoreDocuments([first!.id, second!.id])
    expect((await store.getById(first!.id))?.deletedAt).toBeNull()
    expect((await store.getById(second!.id))?.deletedAt).toBeNull()
  })

  it('merges labels into a selection without duplicates', async () => {
    const store = useDocumentsStore()
    const created = await store.createDocument({ body: 'One', labels: ['home'] })

    await store.addLabels([created!.id], ['home', 'work'])

    expect((await store.getById(created!.id))?.labels).toEqual(['home', 'work'])
  })

  it('stores a cloneable copy of a reactive Document', async () => {
    const store = useDocumentsStore()
    const created = await store.createDocument({ body: 'One', labels: ['home'] })
    const reactiveDocument = reactive({ ...created!, labels: [...created!.labels] })

    const updated = await store.updateDocument(created!.id, {
      title: 'Lista',
      labels: reactiveDocument.labels
    })

    expect(updated?.labels).toEqual(['home'])
    expect((await store.getById(created!.id))?.title).toBe('Lista')
  })

  it('toggles the favourite flag', async () => {
    const store = useDocumentsStore()
    const created = await store.createDocument({ body: 'Comprar pan' })

    await store.toggleFavourite(created!.id)
    expect((await store.getById(created!.id))?.favourite).toBe(true)

    await store.toggleFavourite(created!.id)
    expect((await store.getById(created!.id))?.favourite).toBe(false)
  })

  it('persists column orders as positions and statuses of tasks', async () => {
    const store = useDocumentsStore()
    const first = await store.createDocument({ type: 'task', body: 'One' })
    const second = await store.createDocument({ type: 'task', body: 'Two' })

    await store.reorderDocuments([
      { status: 'doing', ids: [second!.id, first!.id] }
    ])

    expect(await store.getById(second!.id)).toMatchObject({
      status: 'doing',
      position: 0
    })
    expect(await store.getById(first!.id)).toMatchObject({
      status: 'doing',
      position: 1
    })
  })

  it('skips rows whose position and status already match', async () => {
    const store = useDocumentsStore()
    const created = await store.createDocument({ type: 'task', body: 'One' })
    await store.reorderDocuments([{ status: 'idea', ids: [created!.id] }])

    const row = state.rows.get(created!.id)!
    row.updatedAt = 1

    await store.reorderDocuments([{ status: 'idea', ids: [created!.id] }])

    expect((await store.getById(created!.id))!.updatedAt).toBe(1)
  })

  it('leaves Documents in read-only Spaces in place when reordering', async () => {
    const store = useDocumentsStore()
    const created = await store.createDocument({ type: 'task', body: 'One' })
    state.spaceKind = () => 'read_only'

    await store.reorderDocuments([{ status: 'done', ids: [created!.id] }])

    expect(await store.getById(created!.id)).toMatchObject({
      status: 'idea',
      position: null
    })
  })

  it('leaves non-task Documents untouched when reordering a Board column', async () => {
    const store = useDocumentsStore()
    const created = await store.createDocument({
      type: 'document',
      title: 'Note'
    })

    await store.reorderDocuments([{ status: 'done', ids: [created!.id] }])

    expect(await store.getById(created!.id)).toMatchObject({
      type: 'document',
      status: null,
      position: null
    })
  })
})
