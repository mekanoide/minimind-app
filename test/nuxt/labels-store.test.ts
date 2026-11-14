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

// We expose the mock functions so we can assert on them in tests
const mockAddItem = vi.fn().mockImplementation((_, item) =>
  Promise.resolve({ id: crypto.randomUUID(), ...item })
)
const mockDeleteItem = vi.fn().mockResolvedValue(undefined)
const mockUpdateItem = vi
  .fn()
  .mockImplementation((_, item) => Promise.resolve(item))

vi.mock('../../app/composables/useDatabase', () => ({
  useDatabase: () => ({
    getItemsByContext: vi.fn().mockResolvedValue([]),
    addItem: mockAddItem,
    deleteItem: mockDeleteItem,
    updateItem: mockUpdateItem
  })
}))

import { useLabelsStore } from '../../app/stores/labels'
import type { Label } from '../../types/content'

function makeLabel(overrides: Partial<Label>): Label {
  return {
    id: crypto.randomUUID(),
    name: 'Untitled',
    color: '01',
    contextId: 'test-ctx-id',
    contextSlot: 1,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    deletedAt: null,
    syncedAt: null,
    ...overrides
  }
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks() // reset call counts between tests
})

describe('useLabelsStore', () => {
  describe('addNewLabel', () => {
    it('returns the existing label without calling the DB when name matches', async () => {
      const store = useLabelsStore()
      const existing = makeLabel({ id: 'existing-id', name: 'Work' })
      store.labels = [existing]

      const result = await store.addNewLabel('Work')

      expect(result?.id).toBe('existing-id')
      // The deduplication check must prevent any DB write
      expect(mockAddItem).not.toHaveBeenCalled()
    })

    it('deduplication is case-insensitive', async () => {
      const store = useLabelsStore()
      store.labels = [makeLabel({ id: 'existing-id', name: 'Work' })]

      const result = await store.addNewLabel('WORK')

      expect(result?.id).toBe('existing-id')
      expect(mockAddItem).not.toHaveBeenCalled()
    })

    it('creates a new label in the DB when the name does not exist', async () => {
      const store = useLabelsStore()
      store.labels = []

      await store.addNewLabel('Personal')

      expect(mockAddItem).toHaveBeenCalledOnce()
    })
  })

  describe('removeLabel', () => {
    it('removes the label from the in-memory list', async () => {
      const store = useLabelsStore()
      store.labels = [
        makeLabel({ id: 'keep', name: 'Keep' }),
        makeLabel({ id: 'remove-me', name: 'Remove' })
      ]

      await store.removeLabel('remove-me')

      expect(store.labels.map((l) => l.id)).not.toContain('remove-me')
      expect(store.labels).toHaveLength(1)
    })

    it('soft deletes so the tombstone can reach the Space', async () => {
      const store = useLabelsStore()
      store.labels = [makeLabel({ id: 'label-1' })]

      await store.removeLabel('label-1')

      // A hard delete leaves nothing to publish: the other accounts would keep
      // the label forever.
      expect(mockDeleteItem).not.toHaveBeenCalled()
      expect(mockUpdateItem).toHaveBeenCalledWith('labels', {
        id: 'label-1',
        deletedAt: expect.any(Number)
      })
    })
  })

  describe('label filter', () => {
    it('toggles a label in and out of the filter', async () => {
      const store = useLabelsStore()

      store.toggleLabelFilter('work')
      store.toggleLabelFilter('home')
      expect(store.selectedLabelIds).toEqual(['work', 'home'])
      expect(store.isFiltering).toBe(true)

      store.toggleLabelFilter('work')
      expect(store.selectedLabelIds).toEqual(['home'])

      store.toggleLabelFilter('home')
      expect(store.selectedLabelIds).toEqual([])
      expect(store.isFiltering).toBe(false)
    })

    it('replaces the filter wholesale when the page toolbar sets it', async () => {
      const store = useLabelsStore()
      store.toggleLabelFilter('work')

      store.setLabelFilter(['home', 'home', 'clients'])

      // Duplicates collapse: two chips pointing at one id would toggle twice.
      expect(store.selectedLabelIds).toEqual(['home', 'clients'])
    })

    it('clears every filter at once', async () => {
      const store = useLabelsStore()
      store.setLabelFilter(['work', 'home'])

      store.clearLabelFilter()

      expect(store.selectedLabelIds).toEqual([])
      expect(store.isFiltering).toBe(false)
    })
  })
})
