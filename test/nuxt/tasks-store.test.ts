import { describe, it, expect, beforeEach, vi } from 'vite-plus/test'
import { setActivePinia, createPinia } from 'pinia'

// vi.mock() is hoisted by Vitest — it always runs before imports, regardless
// of where it appears in the file. We use it to replace real modules with
// controlled fakes so tests don't touch the real database or other stores.

// Replace Dexie's liveQuery with a stub that does nothing.
// The real liveQuery starts a reactive IndexedDB subscription — we don't need
// that here; we'll set store.tasks directly in each test.
vi.mock('dexie', async (importOriginal) => {
  const actual = await importOriginal<typeof import('dexie')>()
  return {
    ...actual,
    liveQuery: vi.fn(() => ({
      subscribe: vi.fn(() => ({ unsubscribe: vi.fn() }))
    }))
  }
})

// Provide a minimal contexts store so the watch inside tasks store
// doesn't crash on initialisation.
vi.mock('../../app/stores/contexts', () => ({
  useContextsStore: () => ({
    currentContext: { id: 'test-ctx-id', slot: 1, name: 'Test' }
  })
}))

// Replace useDatabase with a no-op stub.
// We won't be calling any real DB operations in these tests.
vi.mock('../../app/composables/useDatabase', () => ({
  useDatabase: () => ({
    getItemsByContext: vi.fn().mockResolvedValue([]),
    addItem: vi.fn(),
    updateItem: vi.fn(),
    getItemById: vi.fn()
  })
}))

import { useTasksStore } from '../../app/stores/tasks'
import type { Task } from '../../types/content'

// Factory to build minimal task objects without repeating boilerplate
function makeTask(overrides: Partial<Task>): Task {
  return {
    id: crypto.randomUUID(),
    title: 'Untitled',
    contextId: 'test-ctx-id',
    contextSlot: 1,
    completed: false,
    position: 0,
    priority: null,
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

describe('useTasksStore', () => {
  describe('sortedPendingTasks', () => {
    it('only contains non-completed tasks', () => {
      const store = useTasksStore()
      store.tasks = [
        makeTask({ title: 'Pending', completed: false }),
        makeTask({ title: 'Done', completed: true })
      ]

      const titles = store.sortedPendingTasks.map((t) => t.title)

      expect(titles).toContain('Pending')
      expect(titles).not.toContain('Done')
    })

    it('sorts by position descending by default (user order)', () => {
      const store = useTasksStore()
      store.tasks = [
        makeTask({ title: 'First added', position: 0 }),
        makeTask({ title: 'Second added', position: 1 }),
        makeTask({ title: 'Third added', position: 2 })
      ]

      // Default sort strategy 'user' is (a, b) => b.position - a.position,
      // so higher position numbers appear first (most recently added first)
      const titles = store.sortedPendingTasks.map((t) => t.title)

      expect(titles[0]).toBe('Third added')
      expect(titles[2]).toBe('First added')
    })

    it('is empty when all tasks are completed', () => {
      const store = useTasksStore()
      store.tasks = [
        makeTask({ completed: true }),
        makeTask({ completed: true })
      ]

      expect(store.sortedPendingTasks).toHaveLength(0)
    })
  })

  describe('sortedCompletedTasks', () => {
    it('only contains completed tasks', () => {
      const store = useTasksStore()
      store.tasks = [
        makeTask({ title: 'Pending', completed: false }),
        makeTask({ title: 'Done', completed: true })
      ]

      const titles = store.sortedCompletedTasks.map((t) => t.title)

      expect(titles).toContain('Done')
      expect(titles).not.toContain('Pending')
    })

    it('is empty when no tasks are completed', () => {
      const store = useTasksStore()
      store.tasks = [makeTask({ completed: false })]

      expect(store.sortedCompletedTasks).toHaveLength(0)
    })
  })
})
