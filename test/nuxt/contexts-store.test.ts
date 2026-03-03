import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'

// The contexts store calls useNuxtApp().$i18n to translate default context names.
// In the test environment $i18n is undefined because Supabase fails before i18n
// initialises. mockNuxtImport is the proper way to replace a Nuxt auto-import —
// it patches the resolved module at the Nuxt layer, unlike vi.mock('#imports').
mockNuxtImport('useNuxtApp', () => () => ({
  $i18n: { t: (key: string) => key }
}))

vi.mock('dexie', async (importOriginal) => {
  const actual = await importOriginal<typeof import('dexie')>()
  return {
    ...actual,
    liveQuery: vi.fn(() => ({
      subscribe: vi.fn(() => ({ unsubscribe: vi.fn() }))
    }))
  }
})

vi.mock('../../app/composables/useDatabase', () => ({
  useDatabase: () => ({
    get: vi.fn().mockResolvedValue([]),
    getItems: vi.fn().mockResolvedValue([]),
    getItemsByContext: vi.fn().mockResolvedValue([]),
    addItem: vi.fn().mockImplementation((_, item) => Promise.resolve(item)),
    updateItem: vi.fn().mockImplementation((_, item) => Promise.resolve(item)),
    updateInBulk: vi.fn().mockResolvedValue([]),
    deleteItem: vi.fn().mockResolvedValue(undefined),
    deleteContext: vi.fn().mockResolvedValue(undefined),
    getItemById: vi.fn().mockResolvedValue(null),
    db: {
      notes: { where: vi.fn(() => ({ equals: vi.fn(() => ({ modify: vi.fn().mockResolvedValue(0) })) })) },
      tasks: { where: vi.fn(() => ({ equals: vi.fn(() => ({ modify: vi.fn().mockResolvedValue(0) })) })) },
      lists: { where: vi.fn(() => ({ equals: vi.fn(() => ({ modify: vi.fn().mockResolvedValue(0) })) })) },
      labels: { where: vi.fn(() => ({ equals: vi.fn(() => ({ modify: vi.fn().mockResolvedValue(0) })) })) }
    }
  })
}))

import { useContextsStore } from '../../app/stores/contexts'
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
})
