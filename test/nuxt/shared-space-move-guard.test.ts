import { beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('dexie', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('dexie')
  return {
    ...actual,
    liveQuery: vi.fn(() => ({
      subscribe: vi.fn(() => ({ unsubscribe: vi.fn() }))
    }))
  }
})

const { dbOps } = vi.hoisted(() => ({
  dbOps: {
    getItemsByContext: vi.fn().mockResolvedValue([]),
    addItem: vi.fn().mockImplementation((_, item) => Promise.resolve(item)),
    updateItem: vi.fn().mockImplementation((_, item) => Promise.resolve(item)),
    getItemById: vi.fn().mockResolvedValue(null),
    setPreference: vi.fn().mockResolvedValue(undefined),
    getPreference: vi.fn().mockResolvedValue(null),
    db: {}
  }
}))

vi.mock('../../app/composables/useDatabase', () => ({
  useDatabase: () => dbOps
}))

vi.mock('../../app/stores/contexts', () => ({
  useContextsStore: () => ({
    currentContext: { id: 'personal-space', slot: 1, name: 'Personal' },
    isCurrentContextReadOnly: false,
    isSpaceShared: (id: string) => id === 'shared-space',
    spaceKind: () => 'member'
  })
}))

import { SharedSpaceMoveError } from '../../app/utils/errors'
import { useEntityStore } from '../../app/composables/useEntityStore'

type Row = {
  id: string
  createdAt: number
  updatedAt: number
  deletedAt: number | null
  syncedAt: number | null
  contextId: string
}

function makeStore() {
  return useEntityStore<Row>({ table: 'notes' })
}

beforeEach(() => {
  setActivePinia(createPinia())
  dbOps.updateItem.mockClear()
  dbOps.getItemById.mockReset()
})

describe('shared Space move guard in the entity store', () => {
  it('refuses to move content out of a shared Space', async () => {
    dbOps.getItemById.mockResolvedValue({ id: 'note-1', contextId: 'shared-space' })
    const store = makeStore()

    await expect(
      store.moveToContext(['note-1'], 'personal-space')
    ).rejects.toBeInstanceOf(SharedSpaceMoveError)
    expect(dbOps.updateItem).not.toHaveBeenCalled()
  })

  it('refuses to move content into a shared Space', async () => {
    dbOps.getItemById.mockResolvedValue({
      id: 'note-1',
      contextId: 'personal-space'
    })
    const store = makeStore()

    await expect(
      store.moveToContext(['note-1'], 'shared-space')
    ).rejects.toBeInstanceOf(SharedSpaceMoveError)
    expect(dbOps.updateItem).not.toHaveBeenCalled()
  })

  it('moves content between personal Spaces', async () => {
    dbOps.getItemById.mockResolvedValue({
      id: 'note-1',
      contextId: 'personal-space'
    })
    const store = makeStore()

    await store.moveToContext(['note-1'], 'personal-space-2')

    expect(dbOps.updateItem).toHaveBeenCalledWith('notes', {
      id: 'note-1',
      contextId: 'personal-space-2'
    })
  })
})
