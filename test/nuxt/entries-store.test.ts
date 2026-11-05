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

import { useEntriesStore } from '../../app/stores/entries'
import type { JournalEntry } from '../../types/content'

function makeEntry(overrides: Partial<JournalEntry>): JournalEntry {
  return {
    id: crypto.randomUUID(),
    content: '',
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
})

describe('useEntriesStore', () => {
  describe('sortedItems (chronological descending)', () => {
    it('shows newest entry first', () => {
      const store = useEntriesStore()
      const now = Date.now()
      store.entries = [
        makeEntry({ content: 'Newest', createdAt: now }),
        makeEntry({ content: 'Oldest', createdAt: now - 2000 }),
        makeEntry({ content: 'Middle', createdAt: now - 1000 })
      ]

      // Default: sortBy='creation', sortOrder='desc' → newest first
      expect(store.sortedItems[0]!.content).toBe('Newest')
      expect(store.sortedItems[1]!.content).toBe('Middle')
      expect(store.sortedItems[2]!.content).toBe('Oldest')
    })
  })

  describe('addEntry', () => {
    it('creates an entry with the given content', async () => {
      const store = useEntriesStore()
      const entry = await store.addEntry('Hello world')

      expect(entry).not.toBeNull()
      expect(entry!.content).toBe('Hello world')
    })
  })

  describe('updateEntry', () => {
    it('updates entry content', async () => {
      const store = useEntriesStore()
      const entry = makeEntry({ id: 'e1', content: 'Original' })
      store.entries = [entry]

      await store.updateEntry({ id: 'e1', content: 'Updated' })

      expect(store.entries[0]!.content).toBe('Updated')
    })
  })

  describe('removeEntry', () => {
    it('soft-deletes an entry by setting deletedAt', async () => {
      const store = useEntriesStore()
      const entry = makeEntry({ id: 'e1' })
      store.entries = [entry]

      await store.removeEntry('e1')

      expect(store.entries[0]!.deletedAt).not.toBeNull()
    })
  })

  describe('restoreEntry', () => {
    it('restores an entry by setting deletedAt to null', async () => {
      const store = useEntriesStore()
      const entry = makeEntry({ id: 'e1', deletedAt: Date.now() })
      store.entries = [entry]

      await store.restoreEntry('e1')

      expect(store.entries[0]!.deletedAt).toBeNull()
    })
  })
})
