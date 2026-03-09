import { describe, it, expect, beforeEach, vi } from 'vitest'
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

// Shared mock functions so both the store and tests reference the same instance.
const mockUpdateItem = vi.hoisted(() => vi.fn())
const mockAddItem = vi.hoisted(() => vi.fn())
const mockGetItemById = vi.hoisted(() => vi.fn())

// Replace useDatabase with a stub using shared mocks.
vi.mock('../../app/composables/useDatabase', () => ({
  useDatabase: () => ({
    getItemsByContext: vi.fn().mockResolvedValue([]),
    addItem: mockAddItem,
    updateItem: mockUpdateItem,
    getItemById: mockGetItemById
  })
}))

import { useTasksStore } from '../../app/stores/tasks'
import type { Task } from '../../types/content'

// Factory to build minimal task objects without repeating boilerplate
function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: crypto.randomUUID(),
    title: 'Untitled',
    description: '',
    contextId: 'test-ctx-id',
    contextSlot: 1,
    completed: false,
    position: 0,
    priority: null,
    labels: [],
    progress: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    deletedAt: null,
    syncedAt: null,
    ...overrides
  } as Task
}

beforeEach(() => {
  setActivePinia(createPinia())
  mockUpdateItem.mockReset()
  mockAddItem.mockReset()
  mockGetItemById.mockReset()
})

describe('useTasksStore', () => {
  describe('sortedPendingTasks', () => {
    it('only contains non-completed tasks', () => {
      const store = useTasksStore()
      store.tasks = [
        makeTask({ title: 'Pending', completed: false }),
        makeTask({ title: 'Done', completed: true })
      ]

      const titles = store.sortedPendingTasks.map((t: Task) => t.title)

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
      const titles = store.sortedPendingTasks.map((t: Task) => t.title)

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

      const titles = store.sortedCompletedTasks.map((t: Task) => t.title)

      expect(titles).toContain('Done')
      expect(titles).not.toContain('Pending')
    })

    it('is empty when no tasks are completed', () => {
      const store = useTasksStore()
      store.tasks = [makeTask({ completed: false })]

      expect(store.sortedCompletedTasks).toHaveLength(0)
    })
  })

  describe('kanban columns', () => {
    it('pendingKanbanTasks filters tasks with progress pending', () => {
      const store = useTasksStore()
      store.tasks = [
        makeTask({ progress: 'pending', completed: false }),
        makeTask({ progress: 'ready', completed: false }),
        makeTask({ progress: 'done', completed: true })
      ]

      expect(store.pendingKanbanTasks).toHaveLength(1)
      expect(store.pendingKanbanTasks[0]?.progress).toBe('pending')
    })

    it('readyTasks filters tasks with progress ready', () => {
      const store = useTasksStore()
      store.tasks = [
        makeTask({ progress: 'pending', completed: false }),
        makeTask({ progress: 'ready', completed: false }),
        makeTask({ progress: 'doing', completed: false })
      ]

      expect(store.readyTasks).toHaveLength(1)
      expect(store.readyTasks[0]?.progress).toBe('ready')
    })

    it('doingTasks filters tasks with progress doing', () => {
      const store = useTasksStore()
      store.tasks = [
        makeTask({ progress: 'doing', completed: false }),
        makeTask({ progress: 'ready', completed: false })
      ]

      expect(store.doingTasks).toHaveLength(1)
      expect(store.doingTasks[0]?.progress).toBe('doing')
    })

    it('doneTasks filters tasks with progress done', () => {
      const store = useTasksStore()
      store.tasks = [
        makeTask({ progress: 'done', completed: true }),
        makeTask({ progress: 'pending', completed: false })
      ]

      expect(store.doneTasks).toHaveLength(1)
      expect(store.doneTasks[0]?.progress).toBe('done')
    })

    it('kanbanColumns contains all four column groups', () => {
      const store = useTasksStore()
      store.tasks = [
        makeTask({ progress: 'pending' }),
        makeTask({ progress: 'ready' }),
        makeTask({ progress: 'doing' }),
        makeTask({ progress: 'done', completed: true })
      ]

      expect(Object.keys(store.kanbanColumns)).toEqual([
        'pending',
        'ready',
        'doing',
        'done'
      ])
      expect(store.kanbanColumns.pending).toHaveLength(1)
      expect(store.kanbanColumns.ready).toHaveLength(1)
      expect(store.kanbanColumns.doing).toHaveLength(1)
      expect(store.kanbanColumns.done).toHaveLength(1)
    })

    it('sorts tasks within a column by position', () => {
      const store = useTasksStore()
      store.tasks = [
        makeTask({ title: 'B', progress: 'pending', position: 2 }),
        makeTask({ title: 'A', progress: 'pending', position: 0 }),
        makeTask({ title: 'C', progress: 'pending', position: 1 })
      ]

      const titles = store.pendingKanbanTasks.map((t: Task) => t.title)
      expect(titles).toEqual(['A', 'C', 'B'])
    })

    it('excludes completed tasks from non-done columns', () => {
      const store = useTasksStore()
      store.tasks = [
        makeTask({ progress: 'pending', completed: true }),
        makeTask({ progress: 'ready', completed: true }),
        makeTask({ progress: 'doing', completed: true })
      ]

      expect(store.pendingKanbanTasks).toHaveLength(0)
      expect(store.readyTasks).toHaveLength(0)
      expect(store.doingTasks).toHaveLength(0)
    })
  })

  describe('moveTaskToColumn', () => {
    it('sets completed true when moving to done', async () => {
      const store = useTasksStore()
      const task = makeTask({ progress: 'doing', completed: false })
      store.tasks = [task]

      await store.moveTaskToColumn(task.id, 'done')

      expect(mockUpdateItem).toHaveBeenCalledWith('tasks', expect.objectContaining({
        id: task.id,
        progress: 'done',
        completed: true
      }))
    })

    it('sets completed false when moving away from done', async () => {
      const store = useTasksStore()
      const task = makeTask({ progress: 'done', completed: true })
      store.tasks = [task]

      await store.moveTaskToColumn(task.id, 'pending')

      expect(mockUpdateItem).toHaveBeenCalledWith('tasks', expect.objectContaining({
        id: task.id,
        progress: 'pending',
        completed: false
      }))
    })
  })

  describe('migrateTasksToKanban', () => {
    it('sets incomplete tasks to pending', async () => {
      const store = useTasksStore()
      const task = makeTask({ completed: false, progress: null })
      store.tasks = [task]

      await store.migrateTasksToKanban()

      expect(mockUpdateItem).toHaveBeenCalledWith('tasks', expect.objectContaining({
        id: task.id,
        progress: 'pending'
      }))
    })

    it('sets completed tasks to done', async () => {
      const store = useTasksStore()
      const task = makeTask({ completed: true, progress: null })
      store.tasks = [task]

      await store.migrateTasksToKanban()

      expect(mockUpdateItem).toHaveBeenCalledWith('tasks', expect.objectContaining({
        id: task.id,
        progress: 'done'
      }))
    })

    it('does not modify tasks that already have a progress value', async () => {
      const store = useTasksStore()
      const task = makeTask({ completed: false, progress: 'doing' })
      store.tasks = [task]

      await store.migrateTasksToKanban()

      expect(mockUpdateItem).not.toHaveBeenCalled()
    })
  })
})
