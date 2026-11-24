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

import { useNotesStore } from '../../app/stores/notes'
import type { Note } from '../../types/content'

function makeNote(overrides: Partial<Note>): Note {
  return {
    id: crypto.randomUUID(),
    title: 'Untitled',
    content: '',
    preview: '',
    contextId: 'test-ctx-id',
    contextSlot: 1,
    favourite: false,
    labels: [],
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

describe('useNotesStore', () => {
  describe('sortedFavouriteNotes / sortedRegularNotes', () => {
    it('puts favourite notes in sortedFavouriteNotes', () => {
      const store = useNotesStore()
      store.notes = [
        makeNote({ title: 'Regular' }),
        makeNote({ title: 'Starred', favourite: true })
      ]

      expect(store.sortedFavouriteNotes.map((n) => n.title)).toContain('Starred')
      expect(store.sortedRegularNotes.map((n) => n.title)).toContain('Regular')
      expect(store.sortedFavouriteNotes.map((n) => n.title)).not.toContain('Regular')
    })
  })

  describe('sort by modification (default)', () => {
    it('shows most recently updated note first', () => {
      const store = useNotesStore()
      const now = Date.now()
      store.notes = [
        makeNote({ title: 'Oldest', updatedAt: now - 2000 }),
        makeNote({ title: 'Middle', updatedAt: now - 1000 }),
        makeNote({ title: 'Newest', updatedAt: now })
      ]

      // Default: sortBy='modification', sortOrder='desc' → newest first
      expect(store.sortedRegularNotes[0]!.title).toBe('Newest')
      expect(store.sortedRegularNotes[2]!.title).toBe('Oldest')
    })
  })

  describe('sort by title', () => {
    it('orders notes A→Z when sortBy=title and sortOrder=desc', () => {
      const store = useNotesStore()
      store.notes = [
        makeNote({ title: 'Cherry' }),
        makeNote({ title: 'Apple' }),
        makeNote({ title: 'Banana' })
      ]
      store.sortBy = 'title'
      store.sortOrder = 'desc'

      const titles = store.sortedRegularNotes.map((n) => n.title)
      expect(titles).toEqual(['Apple', 'Banana', 'Cherry'])
    })
  })

  describe('createNote', () => {
    it('creates a note with content, labels and a stripped preview', async () => {
      const store = useNotesStore()
      const note = await store.createNote({
        title: 'Groceries',
        content: '<p>Milk &amp; eggs</p>',
        labels: ['label-1']
      })

      expect(note?.title).toBe('Groceries')
      expect(note?.content).toBe('<p>Milk &amp; eggs</p>')
      expect(note?.labels).toEqual(['label-1'])
      // `add` skips `beforeUpdate`, so the preview has to come from here.
      expect(note?.preview).toContain('Milk &amp; eggs')
      expect(note?.preview).not.toContain('<p>')
    })
  })

  describe('importNote', () => {
    it('computes the preview so a freshly imported card renders', async () => {
      const store = useNotesStore()
      const note = await store.importNote('Imported', '# Hello\nBody')

      expect(note?.preview).toContain('Hello')
    })
  })

  describe('toggleFavouriteNotesInBulk', () => {
    it('unfavourites all when every selected note is already a favourite', async () => {
      const store = useNotesStore()
      const noteA = makeNote({ id: 'a', favourite: true })
      const noteB = makeNote({ id: 'b', favourite: true })
      store.notes = [noteA, noteB]

      await store.toggleFavouriteNotesInBulk(['a', 'b'])

      expect(store.notes.every((n) => !n.favourite)).toBe(true)
    })

    it('favourites all when at least one selected note is not a favourite', async () => {
      const store = useNotesStore()
      const noteA = makeNote({ id: 'a', favourite: true })
      const noteB = makeNote({ id: 'b', favourite: false })
      store.notes = [noteA, noteB]

      await store.toggleFavouriteNotesInBulk(['a', 'b'])

      expect(store.notes.every((n) => n.favourite)).toBe(true)
    })
  })
})
