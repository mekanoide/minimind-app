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

const { dbOps, mockDb } = vi.hoisted(() => {
  const table = () => ({
    where: vi.fn(() => ({
      equals: vi.fn(() => ({ modify: vi.fn().mockResolvedValue(0) }))
    }))
  })
  const mockDb = {
    notes: table(),
    tasks: table(),
    lists: table(),
    labels: table(),
    entries: table(),
    documents: table(),
    space_labels: table(),
    contexts: {
      update: vi.fn().mockResolvedValue(1),
      put: vi.fn().mockResolvedValue(undefined),
      get: vi.fn().mockResolvedValue(undefined),
      toArray: vi.fn().mockResolvedValue([])
    },
    spaces: {
      update: vi.fn().mockResolvedValue(1),
      put: vi.fn().mockResolvedValue(undefined),
      toArray: vi.fn().mockResolvedValue([])
    },
    preferences: {
      toArray: vi.fn().mockResolvedValue([]),
      get: vi.fn().mockResolvedValue(undefined),
      put: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined)
    },
    transaction: vi.fn(
      async (
        _mode: string,
        _tables: unknown,
        callback: () => Promise<unknown>
      ) => callback()
    )
  }
  const dbOps = {
    get: vi.fn().mockResolvedValue([]),
    getItems: vi.fn().mockResolvedValue([]),
    getItemsByContext: vi.fn().mockResolvedValue([]),
    addItem: vi.fn().mockImplementation((_, item) => Promise.resolve(item)),
    updateItem: vi.fn().mockImplementation((_, item) => Promise.resolve(item)),
    updateInBulk: vi.fn().mockResolvedValue([]),
    deleteItem: vi.fn().mockResolvedValue(undefined),
    deleteContext: vi.fn().mockResolvedValue(undefined),
    getItemById: vi.fn().mockResolvedValue(null),
    db: mockDb
  }
  return { dbOps, mockDb }
})

vi.mock('../../app/composables/useDatabase', () => ({
  useDatabase: () => dbOps
}))

import { useContextsStore } from '../../app/stores/contexts'
import { SharedSpaceMoveError } from '../../app/utils/errors'
import type { Context } from '../../types/content'

function makeContext(overrides: Partial<Context>): Context {
  return {
    id: crypto.randomUUID(),
    name: 'Test context',
    slot: 1,
    position: 0,
    color: '01',
    contextId: '',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    deletedAt: null,
    syncedAt: null,
    ...overrides
  }
}

beforeEach(() => {
  setActivePinia(createPinia())
  localStorage.clear()
})

describe('useContextsStore', () => {
  describe('availableColors', () => {
    it('returns all 12 colors when no contexts exist', () => {
      const store = useContextsStore()
      expect(store.availableColors).toHaveLength(12)
    })

    it('excludes colors already used by existing contexts', () => {
      const store = useContextsStore()
      store.contexts = [
        makeContext({ color: '01' }),
        makeContext({ color: '02' })
      ]

      expect(store.availableColors).not.toContain('01')
      expect(store.availableColors).not.toContain('02')
      expect(store.availableColors).toContain('03')
      expect(store.availableColors).toHaveLength(10)
    })
  })

  describe('openContextSwitcherForMove / clearPendingMove', () => {
    it('stores the pending move and opens the switcher', () => {
      const store = useContextsStore()

      store.openContextSwitcherForMove('notes', ['note-1', 'note-2'])

      expect(store.isSwitchingContexts).toBe(true)
      expect(store.pendingMove).toEqual({ type: 'notes', ids: ['note-1', 'note-2'] })
    })

    it('clears the pending move and closes the switcher', () => {
      const store = useContextsStore()
      store.openContextSwitcherForMove('tasks', ['task-1'])

      store.clearPendingMove()

      expect(store.isSwitchingContexts).toBe(false)
      expect(store.pendingMove).toBeNull()
    })
  })

  describe('sharing roles and read-only Spaces', () => {
    it('reports the kind of each Space, read-only winning over member', () => {
      const store = useContextsStore()
      store.spaceRoles = { 'space-member': 'member', 'space-frozen': 'member' }
      store.readOnlySpaceIds = new Set(['space-frozen'])

      expect(store.spaceKind('space-local')).toBe('owner')
      expect(store.spaceKind('space-member')).toBe('member')
      expect(store.spaceKind('space-frozen')).toBe('read_only')
    })

    it('knows which Spaces are shared or read-only', () => {
      const store = useContextsStore()
      store.spaceRoles = { 'space-member': 'member' }
      store.readOnlySpaceIds = new Set(['space-frozen'])

      expect(store.isSpaceShared('space-member')).toBe(true)
      expect(store.isSpaceShared('space-frozen')).toBe(true)
      expect(store.isSpaceShared('space-local')).toBe(false)
    })

    it('flags the current Space as read-only', async () => {
      const store = useContextsStore()
      const frozen = makeContext({ id: 'space-frozen' })
      store.contexts = [frozen]
      store.readOnlySpaceIds = new Set(['space-frozen'])
      await store.setCurrentContext(frozen)

      expect(store.isCurrentContextReadOnly).toBe(true)
    })

    it("ignores a member's name and colour change but allows a soft delete", async () => {
      const store = useContextsStore()
      const member = makeContext({ id: 'space-member', name: 'Shared name' })
      store.contexts = [member]
      store.spaceRoles = { 'space-member': 'member' }
      mockDb.contexts.update.mockClear()

      await store.updateContext({ id: 'space-member', name: 'Renamed', color: '02' })

      expect(store.contexts[0]?.name).toBe('Shared name')
      expect(store.contexts[0]?.color).toBe('01')
      const changes = mockDb.contexts.update.mock.calls[0]?.[1] as Record<string, unknown>
      expect(changes.name).toBeUndefined()
      expect(changes.color).toBeUndefined()

      await store.updateContext({ id: 'space-member', deletedAt: 123 })

      expect(store.contexts[0]?.deletedAt).toBe(123)
    })

    it('lets an owner rename their own Space', async () => {
      const store = useContextsStore()
      store.contexts = [makeContext({ id: 'space-local' })]

      await store.updateContext({ id: 'space-local', name: 'Renamed' })

      expect(store.contexts[0]?.name).toBe('Renamed')
    })

    it('reports pending requests per Space', () => {
      const store = useContextsStore()

      store.setPendingRequestCounts({ 'space-a': 2, 'space-b': 1 })

      expect(store.pendingRequestsFor('space-a')).toBe(2)
      expect(store.pendingRequestsFor('space-c')).toBe(0)
      expect(store.pendingRequestCounts).toEqual({
        'space-a': 2,
        'space-b': 1
      })
    })
  })

  describe('cross-Space move guard', () => {
    it('only allows a move between personal Spaces', async () => {
      const store = useContextsStore()
      store.spaceRoles = { 'space-shared': 'member', 'space-target': 'member' }

      await store.setCurrentContext(makeContext({ id: 'space-personal' }))
      expect(store.canMoveContentToSpace('space-personal-2')).toBe(true)
      expect(store.canMoveContentToSpace('space-target')).toBe(false)

      await store.setCurrentContext(makeContext({ id: 'space-shared' }))
      expect(store.canMoveContentToSpace('space-personal-2')).toBe(false)
    })

    it('rejects the move before any entity store is touched', async () => {
      const store = useContextsStore()
      store.spaceRoles = { 'space-shared': 'member' }
      await store.setCurrentContext(makeContext({ id: 'space-shared' }))

      await expect(
        store.moveContentToContext(
          'notes',
          ['note-1'],
          makeContext({ id: 'space-personal' })
        )
      ).rejects.toBeInstanceOf(SharedSpaceMoveError)
      expect(store.lastMove).toBeNull()
    })
  })
})
