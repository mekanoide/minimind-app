import { describe, it, expect, beforeEach, vi } from 'vite-plus/test'
import { setActivePinia, createPinia } from 'pinia'

vi.mock('dexie', async (importOriginal) => {
  const actual = await importOriginal<typeof import('dexie')>()
  return {
    ...actual,
    liveQuery: vi.fn(() => ({
      subscribe: vi.fn(() => ({ unsubscribe: vi.fn() }))
    }))
  }
})

vi.mock('../../app/stores/contexts', () => ({
  useContextsStore: () => ({
    currentContext: { id: 'test-ctx-id', slot: 1, name: 'Test' }
  })
}))

vi.mock('../../app/composables/useDatabase', () => ({
  useDatabase: () => ({
    getItemsByContext: vi.fn().mockResolvedValue([]),
    addItem: vi.fn().mockImplementation((_, item) => Promise.resolve(item)),
    updateItem: vi.fn().mockImplementation((_, item) => Promise.resolve(item)),
    getItemById: vi.fn().mockResolvedValue(null),
    setPreference: vi.fn().mockResolvedValue(undefined),
    getPreference: vi.fn().mockResolvedValue(null)
  })
}))

import { useReferencesStore } from '../../app/stores/references'
import type { Reference } from '../../types/content'

function makeReference(overrides: Partial<Reference>): Reference {
  return {
    id: crypto.randomUUID(),
    name: 'Untitled',
    description: '',
    contextId: 'test-ctx-id',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    deletedAt: null,
    syncedAt: null,
    ...overrides
  }
}

beforeEach(() => {
  setActivePinia(createPinia())
})

describe('useReferencesStore', () => {
  describe('sortedReferences', () => {
    it('shows most recently updated reference first by default', () => {
      const store = useReferencesStore()
      const now = Date.now()
      store.references = [
        makeReference({ name: 'Oldest', updatedAt: now - 2000 }),
        makeReference({ name: 'Newest', updatedAt: now })
      ]

      // Default: sortBy='modification', sortOrder='desc' → newest first
      expect(store.sortedReferences[0]!.name).toBe('Newest')
    })

    it('orders references A→Z when sortBy=title and sortOrder=desc', () => {
      const store = useReferencesStore()
      store.references = [
        makeReference({ name: 'Zorro' }),
        makeReference({ name: 'Alpha' }),
        makeReference({ name: 'Mike' })
      ]
      store.sortBy = 'title'
      store.sortOrder = 'desc'

      const names = store.sortedReferences.map((r: Reference) => r.name)
      expect(names).toEqual(['Alpha', 'Mike', 'Zorro'])
    })
  })

  describe('toggleSortOrder', () => {
    it('switches sortOrder from desc to asc', async () => {
      const store = useReferencesStore()
      expect(store.sortOrder).toBe('desc')

      await store.toggleSortOrder()

      expect(store.sortOrder).toBe('asc')
    })

    it('switches sortOrder from asc back to desc', async () => {
      const store = useReferencesStore()
      store.sortOrder = 'asc'

      await store.toggleSortOrder()

      expect(store.sortOrder).toBe('desc')
    })
  })
})
