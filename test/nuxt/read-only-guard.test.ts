import { describe, it, expect, beforeEach, vi } from 'vite-plus/test'
import { setActivePinia, createPinia } from 'pinia'

vi.mock('dexie', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('dexie')
  return {
    ...actual,
    liveQuery: vi.fn(() => ({
      subscribe: vi.fn(() => ({ unsubscribe: vi.fn() }))
    }))
  }
})

const { dbOps } = vi.hoisted(() => ({
  dbOps: {
    getItemsByContext: vi.fn().mockResolvedValue([]),
    addItem: vi.fn().mockImplementation((_, item) => Promise.resolve(item)),
    updateItem: vi.fn().mockImplementation((_, item) => Promise.resolve(item)),
    getItemById: vi.fn().mockResolvedValue(null),
    setPreference: vi.fn().mockResolvedValue(undefined),
    getPreference: vi.fn().mockResolvedValue(null),
    db: {}
  }
}))

vi.mock('../../app/composables/useDatabase', () => ({
  useDatabase: () => dbOps
}))

vi.mock('../../app/stores/contexts', () => ({
  useContextsStore: () => ({
    currentContext: { id: 'test-ctx-id', slot: 1, name: 'Read-only Space' },
    isCurrentContextReadOnly: true,
    spaceKind: () => 'read_only'
  })
}))

import { useNotesStore } from '../../app/stores/notes'
import { useEntityStore } from '../../app/composables/useEntityStore'

beforeEach(() => {
  setActivePinia(createPinia())
  dbOps.addItem.mockClear()
  dbOps.updateItem.mockClear()
})

describe('read-only Space write guard', () => {
  it('does not create a note in a read-only Space', async () => {
    const store = useNotesStore()

    expect(await store.addNewNote('Read-only title')).toBeNull()
    expect(dbOps.addItem).not.toHaveBeenCalled()
  })

  it('does not persist an update to a note in a read-only Space', async () => {
    const store = useNotesStore()

    await store.updateNote({ id: 'note-1', title: 'Changed' })

    expect(dbOps.updateItem).not.toHaveBeenCalled()
  })

  it('does not move content into a read-only Space', async () => {
    const store = useEntityStore<{
      id: string
      createdAt: number
      updatedAt: number
      deletedAt: number | null
      syncedAt: number | null
      contextId: string
    }>({ table: 'notes' })

    await store.moveToContext(['note-1'], 'frozen-space')

    expect(dbOps.updateItem).not.toHaveBeenCalled()
  })
})
