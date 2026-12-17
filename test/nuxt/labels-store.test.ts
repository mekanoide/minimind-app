import { describe, it, expect, beforeEach, vi } from 'vite-plus/test'
import { setActivePinia, createPinia } from 'pinia'
import type { Label } from '../../types/v6'

const { state, mockDb, live } = vi.hoisted(() => {
  const state = { labels: new Map<string, Label>(), readOnly: false }
  const live = {
    subscribers: [] as Array<{
      query: () => unknown
      next: (value: unknown) => void
    }>
  }
  const mockDb = {
    space_labels: {
      where: vi.fn(() => ({
        equals: vi.fn(() => ({
          toArray: vi.fn(async () => [...state.labels.values()])
        }))
      })),
      put: vi.fn(async (label: Label) => {
        state.labels.set(label.id, label)
        return label.id
      }),
      update: vi.fn(async (id: string, changes: Partial<Label>) => {
        const current = state.labels.get(id)
        if (current) state.labels.set(id, { ...current, ...changes })
        return current ? 1 : 0
      }),
      get: vi.fn(async (id: string) => state.labels.get(id))
    },
    documents: {
      where: vi.fn(() => ({
        equals: vi.fn(() => ({ toArray: vi.fn().mockResolvedValue([]) }))
      }))
    }
  }
  return { state, mockDb, live }
})

vi.mock('../../app/services/db', () => ({ db: mockDb }))

vi.mock('../../app/services/dbLiveQuery', () => ({
  dbLiveQuery: (query: () => unknown) => ({
    subscribe: (observer: unknown) => {
      const sink =
        typeof observer === 'function'
          ? observer
          : (observer as { next: (value: unknown) => void }).next
      live.subscribers.push({ query, next: sink })
      return { unsubscribe: () => {} }
    }
  })
}))

vi.mock('../../app/stores/spaces', () => ({
  useSpacesStore: () => ({
    currentSpace: { id: 'space-1' },
    get isCurrentSpaceReadOnly() {
      return state.readOnly
    }
  })
}))

import { useLabelsStore } from '../../app/stores/labels'
import { useDocumentsStore } from '../../app/stores/documents'

function makeLabel(overrides: Partial<Label> = {}): Label {
  return {
    id: crypto.randomUUID(),
    spaceId: 'space-1',
    name: 'Untitled',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    deletedAt: null,
    syncedAt: null,
    ...overrides
  }
}

beforeEach(() => {
  setActivePinia(createPinia())
  state.labels.clear()
  state.readOnly = false
  live.subscribers.length = 0
  vi.clearAllMocks()
})

describe('useLabelsStore', () => {
  describe('addNewLabel', () => {
    it('returns the existing label without calling the DB when name matches', async () => {
      const store = useLabelsStore()
      store.labels = [makeLabel({ id: 'existing-id', name: 'work' })]

      const result = await store.addNewLabel('Work')

      expect(result?.id).toBe('existing-id')
      expect(mockDb.space_labels.put).not.toHaveBeenCalled()
    })

    it('creates the label in space_labels with the current Space id', async () => {
      const store = useLabelsStore()

      const created = await store.addNewLabel('Personal')

      expect(created).toMatchObject({ name: 'personal', spaceId: 'space-1' })
      expect(mockDb.space_labels.put).toHaveBeenCalledOnce()
      expect(state.labels.get(created!.id)).toEqual(created)
    })
  })

  describe('renameLabel', () => {
    it('renames in place and republishes the row', async () => {
      const store = useLabelsStore()
      store.labels = [makeLabel({ id: 'label-1', name: 'old' })]

      const renamed = await store.renameLabel('label-1', '  New Name  ')

      expect(renamed?.name).toBe('new name')
      expect(store.labels[0]?.name).toBe('new name')
      expect(mockDb.space_labels.update).toHaveBeenCalledWith('label-1', {
        name: 'new name',
        updatedAt: expect.any(Number)
      })
    })

    it('refuses a name already used by another label', async () => {
      const store = useLabelsStore()
      store.labels = [
        makeLabel({ id: 'a', name: 'work' }),
        makeLabel({ id: 'b', name: 'home' })
      ]

      expect(await store.renameLabel('b', 'WORK')).toBeNull()
      expect(mockDb.space_labels.update).not.toHaveBeenCalled()
    })

    it('refuses an empty name', async () => {
      const store = useLabelsStore()
      store.labels = [makeLabel({ id: 'label-1' })]

      expect(await store.renameLabel('label-1', '   ')).toBeNull()
      expect(mockDb.space_labels.update).not.toHaveBeenCalled()
    })

    it('does nothing in a read-only Space', async () => {
      const store = useLabelsStore()
      store.labels = [makeLabel({ id: 'label-1', name: 'old' })]
      state.readOnly = true

      expect(await store.renameLabel('label-1', 'new')).toBeNull()
      expect(mockDb.space_labels.update).not.toHaveBeenCalled()
    })
  })

  describe('removeLabel', () => {
    it('removes the label from the in-memory list', async () => {
      const store = useLabelsStore()
      store.labels = [
        makeLabel({ id: 'keep', name: 'keep' }),
        makeLabel({ id: 'remove-me', name: 'remove' })
      ]

      await store.removeLabel('remove-me')

      expect(store.labels.map((label) => label.id)).not.toContain('remove-me')
      expect(store.labels).toHaveLength(1)
    })

    it('soft deletes so the tombstone can reach the Space', async () => {
      const store = useLabelsStore()
      store.labels = [makeLabel({ id: 'label-1' })]

      await store.removeLabel('label-1')

      expect(mockDb.space_labels.update).toHaveBeenCalledWith('label-1', {
        deletedAt: expect.any(Number),
        updatedAt: expect.any(Number)
      })
    })

    it('does nothing in a read-only Space', async () => {
      const store = useLabelsStore()
      store.labels = [makeLabel({ id: 'label-1' })]
      state.readOnly = true

      await store.removeLabel('label-1')

      expect(mockDb.space_labels.update).not.toHaveBeenCalled()
      expect(store.labels).toHaveLength(1)
    })
  })

  describe('restoreLabel', () => {
    it('clears the soft delete so the label comes back', async () => {
      await useLabelsStore().restoreLabel('label-1')

      expect(mockDb.space_labels.update).toHaveBeenCalledWith('label-1', {
        deletedAt: null,
        updatedAt: expect.any(Number)
      })
    })
  })

  describe('label filter', () => {
    it('toggles a label in and out of the filter', () => {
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

    it('replaces the filter wholesale when the page toolbar sets it', () => {
      const store = useLabelsStore()
      store.toggleLabelFilter('work')

      store.setLabelFilter(['home', 'home', 'clients'])

      expect(store.selectedLabelIds).toEqual(['home', 'clients'])
    })

    it('clears every filter at once', () => {
      const store = useLabelsStore()
      store.setLabelFilter(['work', 'home'])

      store.clearLabelFilter()

      expect(store.selectedLabelIds).toEqual([])
      expect(store.isFiltering).toBe(false)
    })
  })

  describe('loadLabels', () => {
    it('resolves from the existing live query without a second read', async () => {
      state.labels.set('label-1', makeLabel({ id: 'label-1', name: 'work' }))
      const store = useLabelsStore()

      const loaded = store.loadLabels()
      for (const subscriber of live.subscribers) {
        subscriber.next(await subscriber.query())
      }
      await loaded

      expect(store.isLoaded).toBe(true)
      expect(store.labels.map((label) => label.id)).toEqual(['label-1'])
      expect(mockDb.space_labels.where).toHaveBeenCalledTimes(1)
    })
  })

  describe('labelUsage', () => {
    it('updates reactively from the active Space Documents', () => {
      const store = useLabelsStore()
      const documentsStore = useDocumentsStore()

      documentsStore.documents = [
        { id: 'doc-1', labels: ['work', 'home'] },
        { id: 'doc-2', labels: ['work'] }
      ] as never

      expect(store.labelUsage).toEqual({ work: 2, home: 1 })

      documentsStore.documents = [{ id: 'doc-3', labels: ['home'] }] as never
      expect(store.labelUsage).toEqual({ home: 1 })
    })
  })
})
