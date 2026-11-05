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

import { useListsStore } from '../../app/stores/lists'
import type { List } from '../../types/content'

function makeList(overrides: Partial<List>): List {
  return {
    id: crypto.randomUUID(),
    title: 'Untitled',
    items: [],
    contextId: 'test-ctx-id',
    contextSlot: 1,
    favourite: false,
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

describe('useListsStore', () => {
  describe('sortedFavouriteLists / sortedRegularLists', () => {
    it('correctly separates favourite and regular lists', () => {
      const store = useListsStore()
      store.lists = [
        makeList({ title: 'Regular' }),
        makeList({ title: 'Starred', favourite: true })
      ]

      expect(store.sortedFavouriteLists.map((l) => l.title)).toContain('Starred')
      expect(store.sortedRegularLists.map((l) => l.title)).toContain('Regular')
    })
  })

  describe('sortedLists', () => {
    it('includes all lists regardless of favourite status', () => {
      const store = useListsStore()
      store.lists = [
        makeList({ title: 'Regular' }),
        makeList({ title: 'Starred', favourite: true })
      ]

      expect(store.sortedLists).toHaveLength(2)
    })
  })

  describe('toggleFavouriteListsInBulk', () => {
    it('unfavourites all when every selected list is already a favourite', async () => {
      const store = useListsStore()
      store.lists = [
        makeList({ id: 'a', favourite: true }),
        makeList({ id: 'b', favourite: true })
      ]

      await store.toggleFavouriteListsInBulk(['a', 'b'])

      expect(store.lists.every((l) => !l.favourite)).toBe(true)
    })

    it('favourites all when at least one is not a favourite', async () => {
      const store = useListsStore()
      store.lists = [
        makeList({ id: 'a', favourite: false }),
        makeList({ id: 'b', favourite: true })
      ]

      await store.toggleFavouriteListsInBulk(['a', 'b'])

      expect(store.lists.every((l) => l.favourite)).toBe(true)
    })
  })
})
