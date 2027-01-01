import { describe, it, expect, beforeEach, vi } from 'vite-plus/test'
import { setActivePinia, createPinia } from 'pinia'
import type { Space } from '../../types/v6'

const { state, mockDb } = vi.hoisted(() => {
  const state = { spaces: new Map<string, Space>() }
  const mockDb = {
    spaces: {
      toArray: vi.fn(async () => [...state.spaces.values()]),
      add: vi.fn(async (space: Space) => {
        state.spaces.set(space.id, space)
        return space.id
      }),
      update: vi.fn(async (id: string, changes: Partial<Space>) => {
        const current = state.spaces.get(id)
        if (current) state.spaces.set(id, { ...current, ...changes })
        return current ? 1 : 0
      }),
      bulkUpdate: vi.fn().mockResolvedValue(undefined)
    },
    documents: {
      where: vi.fn(() => ({
        equals: vi.fn(() => ({ modify: vi.fn().mockResolvedValue(0) })),
        anyOf: vi.fn(() => ({ modify: vi.fn().mockResolvedValue(0) }))
      }))
    },
    space_labels: {
      where: vi.fn(() => ({
        equals: vi.fn(() => ({ modify: vi.fn().mockResolvedValue(0) }))
      }))
    },
    preferences: { toArray: vi.fn().mockResolvedValue([]) }
  }
  return { state, mockDb }
})

vi.mock('../../app/services/db', () => ({ db: mockDb }))

vi.mock('../../app/services/dbLiveQuery', () => ({
  dbLiveQuery: () => ({
    subscribe: () => ({ unsubscribe: () => {} })
  })
}))

vi.mock('../../app/services/space-sharing', () => ({
  loadSharingPreferences: async () => ({ roles: {}, readOnly: new Set() }),
  loadSpaceRoleIds: async () => new Set<string>(),
  clearSpaceSharingState: vi.fn()
}))

import { useSpacesStore } from '../../app/stores/spaces'
import { SharedSpaceMoveError } from '../../app/utils/errors'

function makeSpace(overrides: Partial<Space> = {}): Space {
  return {
    id: crypto.randomUUID(),
    name: 'Test Space',
    color: '01',
    isDefault: false,
    position: 0,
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
  state.spaces.clear()
  vi.clearAllMocks()
})

describe('useSpacesStore', () => {
  describe('initializeSpaces', () => {
    it('selects the last used Space', async () => {
      const store = useSpacesStore()
      state.spaces.set('space-a', makeSpace({ id: 'space-a', position: 0 }))
      state.spaces.set('space-b', makeSpace({ id: 'space-b', position: 1 }))
      localStorage.setItem('lastSelectedContext', 'space-b')

      await store.initializeSpaces()

      expect(store.currentSpace?.id).toBe('space-b')
      expect(store.isInitialized).toBe(true)
    })

    it('falls back to the Default Space when the stored id is from another database', async () => {
      const store = useSpacesStore()
      const plain = makeSpace({ id: 'space-plain', position: 0 })
      const fallback = makeSpace({
        id: 'space-default',
        position: 1,
        isDefault: true
      })
      state.spaces.set(plain.id, plain)
      state.spaces.set(fallback.id, fallback)
      localStorage.setItem('lastSelectedContext', 'space-from-another-account')

      await store.initializeSpaces()

      expect(store.currentSpace?.id).toBe('space-default')
      expect(localStorage.getItem('lastSelectedContext')).toBe('space-default')
    })

    it('leaves the Active Space empty when there is no Space', async () => {
      const store = useSpacesStore()

      await store.initializeSpaces()

      expect(store.currentSpace).toBeUndefined()
      expect(store.isInitialized).toBe(true)
    })
  })

  describe('availableColors', () => {
    it('returns all 12 colors when no Spaces exist', () => {
      const store = useSpacesStore()
      expect(store.availableColors).toHaveLength(12)
    })

    it('excludes colors already used by existing Spaces', () => {
      const store = useSpacesStore()
      store.spaces = [makeSpace({ color: '01' }), makeSpace({ color: '02' })]

      expect(store.availableColors).not.toContain('01')
      expect(store.availableColors).not.toContain('02')
      expect(store.availableColors).toContain('03')
      expect(store.availableColors).toHaveLength(10)
    })
  })

  describe('openSpaceSwitcherForMove / clearPendingMove', () => {
    it('stores the pending move and opens the switcher', () => {
      const store = useSpacesStore()

      store.openSpaceSwitcherForMove(['doc-1', 'doc-2'])

      expect(store.isSwitchingSpaces).toBe(true)
      expect(store.pendingMove).toEqual({ ids: ['doc-1', 'doc-2'] })
    })

    it('clears the pending move and closes the switcher', () => {
      const store = useSpacesStore()
      store.openSpaceSwitcherForMove(['doc-1'])

      store.clearPendingMove()

      expect(store.isSwitchingSpaces).toBe(false)
      expect(store.pendingMove).toBeNull()
    })
  })

  describe('addNewSpace', () => {
    it('creates a Space in the spaces table, not the v5 contexts table', async () => {
      const store = useSpacesStore()

      const created = await store.addNewSpace('Life')

      expect(created).toMatchObject({
        name: 'Life',
        isDefault: true,
        deletedAt: null
      })
      expect(mockDb.spaces.add).toHaveBeenCalledOnce()
      expect(state.spaces.get(created!.id)).toEqual(created)
    })

    it('uses the colour chosen by the caller', async () => {
      const store = useSpacesStore()

      const created = await store.addNewSpace('Work', '05')

      expect(created).toMatchObject({ name: 'Work', color: '05' })
    })

    it('falls back to the next free colour when the chosen one is unknown', async () => {
      const store = useSpacesStore()

      const created = await store.addNewSpace('Work', 'not-a-colour')

      expect(created?.color).toBe('01')
    })
  })

  describe('ensureDefaultSpace', () => {
    it('creates and selects the Default Space when the database has none', async () => {
      const store = useSpacesStore()
      await store.initializeSpaces()

      const space = await store.ensureDefaultSpace('Life')

      expect(space).toMatchObject({ name: 'Life', isDefault: true })
      expect(store.currentSpace?.id).toBe(space?.id)
      expect(state.spaces.size).toBe(1)
    })

    it('keeps an existing Space instead of creating another one', async () => {
      const existing = makeSpace({ id: 'space-existing', isDefault: true })
      state.spaces.set(existing.id, existing)
      const store = useSpacesStore()

      const space = await store.ensureDefaultSpace('Life')

      expect(space?.id).toBe(existing.id)
      expect(state.spaces.size).toBe(1)
      expect(mockDb.spaces.add).not.toHaveBeenCalled()
    })
  })

  describe('sharing roles and read-only Spaces', () => {
    it('reports the kind of each Space, read-only winning over member', () => {
      const store = useSpacesStore()
      store.spaceRoles = { 'space-member': 'member', 'space-frozen': 'member' }
      store.readOnlySpaceIds = new Set(['space-frozen'])

      expect(store.spaceKind('space-local')).toBe('owner')
      expect(store.spaceKind('space-member')).toBe('member')
      expect(store.spaceKind('space-frozen')).toBe('read_only')
    })

    it('knows which Spaces are shared or read-only', () => {
      const store = useSpacesStore()
      store.spaceRoles = { 'space-member': 'member' }
      store.readOnlySpaceIds = new Set(['space-frozen'])

      expect(store.isSpaceShared('space-member')).toBe(true)
      expect(store.isSpaceShared('space-frozen')).toBe(true)
      expect(store.isSpaceShared('space-local')).toBe(false)
    })

    it('flags the current Space as read-only', async () => {
      const store = useSpacesStore()
      const frozen = makeSpace({ id: 'space-frozen' })
      store.spaces = [frozen]
      store.readOnlySpaceIds = new Set(['space-frozen'])
      await store.setCurrentSpace(frozen)

      expect(store.isCurrentSpaceReadOnly).toBe(true)
    })

    it("ignores a member's name and colour change but allows a soft delete", async () => {
      const store = useSpacesStore()
      const member = makeSpace({ id: 'space-member', name: 'Shared name' })
      store.spaces = [member]
      store.spaceRoles = { 'space-member': 'member' }

      await store.updateSpace({ id: 'space-member', name: 'Renamed', color: '02' })

      expect(store.spaces[0]?.name).toBe('Shared name')
      expect(store.spaces[0]?.color).toBe('01')
      const changes = mockDb.spaces.update.mock.calls[0]?.[1] as Record<
        string,
        unknown
      >
      expect(changes.name).toBeUndefined()
      expect(changes.color).toBeUndefined()

      await store.updateSpace({ id: 'space-member', deletedAt: 123 })

      expect(store.spaces[0]?.deletedAt).toBe(123)
    })

    it('lets an owner rename their own Space', async () => {
      const store = useSpacesStore()
      store.spaces = [makeSpace({ id: 'space-local' })]

      await store.updateSpace({ id: 'space-local', name: 'Renamed' })

      expect(store.spaces[0]?.name).toBe('Renamed')
    })

    it('reports pending requests per Space', () => {
      const store = useSpacesStore()

      store.setPendingRequestCounts({ 'space-a': 2, 'space-b': 1 })

      expect(store.pendingRequestsFor('space-a')).toBe(2)
      expect(store.pendingRequestsFor('space-c')).toBe(0)
    })

    it('reports member counts only for shared Spaces', () => {
      const store = useSpacesStore()
      store.spaceRoles = { 'space-owner': 'owner', 'space-member': 'member' }

      store.setMemberCounts({
        'space-owner': 2,
        'space-member': 3,
        'space-personal': 1
      })

      expect(store.memberCountFor('space-owner')).toBe(2)
      expect(store.memberCountFor('space-member')).toBe(3)
      expect(store.memberCountFor('space-personal')).toBeNull()

      store.setMemberCount('space-owner', 4)
      expect(store.memberCountFor('space-owner')).toBe(4)

      store.setMemberCount('space-owner', 0)
      expect(store.memberCountFor('space-owner')).toBeNull()
    })
  })

  describe('cross-Space move guard', () => {
    it('only allows a move between personal Spaces', async () => {
      const store = useSpacesStore()
      store.spaceRoles = { 'space-shared': 'member', 'space-target': 'member' }

      await store.setCurrentSpace(makeSpace({ id: 'space-personal' }))
      expect(store.canMoveContentToSpace('space-personal-2')).toBe(true)
      expect(store.canMoveContentToSpace('space-target')).toBe(false)

      await store.setCurrentSpace(makeSpace({ id: 'space-shared' }))
      expect(store.canMoveContentToSpace('space-personal-2')).toBe(false)
    })

    it('rejects the move before touching any table', async () => {
      const store = useSpacesStore()
      store.spaceRoles = { 'space-shared': 'member' }
      await store.setCurrentSpace(makeSpace({ id: 'space-shared' }))

      await expect(
        store.moveDocumentsToSpace(['doc-1'], makeSpace({ id: 'space-personal' }))
      ).rejects.toBeInstanceOf(SharedSpaceMoveError)
      expect(mockDb.documents.where).not.toHaveBeenCalled()
    })
  })
})
