import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test'
import {
  absorbLocalContentIntoAccount,
  accountDatabaseName,
  activateAccountDatabase,
  activateLocalDatabase,
  carryOverLocalChanges,
  closeAccountDatabase,
  db,
  deleteAccountDatabase,
  forgetLastAccount,
  getActiveDatabase,
  getDatabaseScope,
  getLastAccount,
  getLocalDatabase,
  rememberLastAccount,
  restoreLastAccountDatabase
} from '../../app/services/db'
import { getDocument, putDocument } from '../../app/services/document-records'

const accounts: string[] = []

function trackAccount(userId: string): string {
  accounts.push(userId)
  return userId
}

async function addContext(name: string) {
  await db.contexts.add({
    id: crypto.randomUUID(),
    name,
    color: 'blue',
    position: 0,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    deletedAt: null,
    syncedAt: null
  } as never)
}

async function countLocal(table: 'contexts' | 'notes' | 'preferences') {
  return getLocalDatabase()[table].count()
}

/** Node has no localStorage; the marker helpers use it only when present. */
function installLocalStorage() {
  const data = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, value)
      },
      removeItem: (key: string) => {
        data.delete(key)
      },
      clear: () => {
        data.clear()
      }
    }
  })
}

function removeLocalStorage() {
  Reflect.deleteProperty(globalThis, 'localStorage')
}

beforeEach(async () => {
  await activateLocalDatabase()
  await getLocalDatabase().contexts.clear()
  await getLocalDatabase().notes.clear()
  await getLocalDatabase().labels.clear()
  await getLocalDatabase().tasks.clear()
  await getLocalDatabase().lists.clear()
  await getLocalDatabase().entries.clear()
  await getLocalDatabase().documents.clear()
  await getLocalDatabase().document_bodies.clear()
  await getLocalDatabase().changes.clear()
  await getLocalDatabase().preferences.clear()
})

afterEach(async () => {
  await activateLocalDatabase()
  await Promise.all(
    accounts.splice(0).map((userId) => deleteAccountDatabase(userId))
  )
})

describe('account-scoped databases', () => {
  it('names account databases after the user id', () => {
    expect(accountDatabaseName('abc')).toBe('minimind-account-abc')
    expect(accountDatabaseName('abc')).not.toBe('minimind')
  })

  it('keeps account writes out of the local-only database', async () => {
    await activateAccountDatabase(trackAccount('user-isolation'))

    expect(getDatabaseScope()).toBe('user-isolation')
    await addContext('Account space')

    expect(await db.contexts.count()).toBe(1)
    expect(await countLocal('contexts')).toBe(0)

    await activateLocalDatabase()
    expect(getDatabaseScope()).toBeNull()
    expect(await db.contexts.count()).toBe(0)

    await addContext('Local space')
    expect(await countLocal('contexts')).toBe(1)
  })

  it('keeps each account isolated from the others', async () => {
    await activateAccountDatabase(trackAccount('user-a'))
    await addContext('A space')

    await activateAccountDatabase(trackAccount('user-b'))
    expect(await db.contexts.count()).toBe(0)
    await addContext('B space')

    await activateAccountDatabase(trackAccount('user-a'))
    expect(await db.contexts.count()).toBe(1)
    const [context] = await db.contexts.toArray()
    expect(context.name).toBe('A space')
  })

  it('keeps the account data when a personal device logs out', async () => {
    await activateAccountDatabase(trackAccount('user-close'))
    await addContext('Kept space')

    await closeAccountDatabase('user-close')
    expect(getDatabaseScope()).toBeNull()

    await activateAccountDatabase('user-close')
    expect(await db.contexts.count()).toBe(1)
  })

  it('deletes only the account copy on a shared device', async () => {
    await activateAccountDatabase(trackAccount('user-shared'))
    await addContext('Removed space')

    await activateLocalDatabase()
    await addContext('Local space')

    await activateAccountDatabase(trackAccount('other'))
    await addContext('Other space')

    await deleteAccountDatabase('user-shared')

    await activateAccountDatabase('user-shared')
    expect(await db.contexts.count()).toBe(0)
    expect(await countLocal('contexts')).toBe(1)

    await activateAccountDatabase(trackAccount('other'))
    expect(await db.contexts.count()).toBe(1)

    await activateLocalDatabase()
    expect(await countLocal('contexts')).toBe(1)
  })

  it('absorbs local content once without deleting it', async () => {
    const local = getLocalDatabase()
    await local.contexts.bulkPut([
      { id: 'ctx-1', name: 'Life', color: 'blue', createdAt: 1, updatedAt: 1, deletedAt: null, syncedAt: null },
      { id: 'ctx-2', name: 'Work', color: 'red', createdAt: 2, updatedAt: 2, deletedAt: null, syncedAt: null }
    ] as never)
    await local.notes.bulkPut([
      { id: 'note-1', contextId: 'ctx-1', title: 'Hello', content: 'Body', preview: 'Body', favourite: false, labels: [], createdAt: 3, updatedAt: 3, deletedAt: null, syncedAt: null }
    ] as never)
    await putDocument(local, {
      id: 'document-1', spaceId: 'ctx-1', type: 'document', title: 'Captured', body: 'Comprar pan', status: null, due: null, priority: false, position: null, favourite: false, labels: [], createdAt: 3, updatedAt: 3, deletedAt: null, syncedAt: null
    })
    await local.spaces.put({
      id: 'ctx-1', name: 'Life', color: '01', isDefault: true, position: 0, createdAt: 1, updatedAt: 1, deletedAt: null, syncedAt: null
    })
    await local.space_labels.put({
      id: 'label-1', spaceId: 'ctx-1', name: 'work', createdAt: 1, updatedAt: 1, deletedAt: null, syncedAt: null
    })
    await local.preferences.put({ key: 'notes_sort_by', value: 'title' }, 'notes_sort_by')
    await local.preferences.put({ key: 'v6_custom_marker', value: 'local' }, 'v6_custom_marker')

    const userId = trackAccount('user-absorb')
    await activateAccountDatabase(userId)
    const summary = await absorbLocalContentIntoAccount()

    expect(summary).toMatchObject({
      contexts: 2,
      notes: 1,
      documents: 1,
      spaces: 1,
      spaceLabels: 1,
      preferences: 1
    })
    expect(await db.contexts.count()).toBe(2)
    expect(await db.notes.count()).toBe(1)
    expect(await db.documents.count()).toBe(1)
    expect((await getDocument(db, 'document-1'))?.body).toBe('Comprar pan')
    expect(await db.spaces.count()).toBe(1)
    expect(await db.space_labels.count()).toBe(1)
    expect(await db.preferences.get('notes_sort_by')).toEqual({
      key: 'notes_sort_by',
      value: 'title'
    })
    expect(await db.preferences.get('v6_custom_marker')).toBeUndefined()

    // Non-destructive: the anonymous copy is still there for a later logout.
    expect(await countLocal('contexts')).toBe(2)
    expect(await countLocal('notes')).toBe(1)
    expect(await getLocalDatabase().documents.count()).toBe(1)

    // Idempotent: a second sign-up on the same device does not duplicate.
    expect(await absorbLocalContentIntoAccount()).toBeNull()
    expect(await db.contexts.count()).toBe(2)
  })

  it('carries queued local changes into the account database', async () => {
    const local = getLocalDatabase()
    await local.contexts.put({
      id: 'ctx-local',
      name: 'Life',
      color: 'blue',
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
      syncedAt: null
    } as never)
    await local.notes.put({
      id: 'note-local',
      contextId: 'ctx-local',
      title: 'Offline note',
      content: 'Body',
      preview: 'Body',
      favourite: false,
      labels: [],
      createdAt: 2,
      updatedAt: 2,
      deletedAt: null,
      syncedAt: null
    } as never)
    await putDocument(local, {
      id: 'note-local', spaceId: 'ctx-local', type: 'document', title: '', body: 'Comprar pan', status: null, due: null, priority: false, position: null, favourite: false, labels: [], createdAt: 2, updatedAt: 2, deletedAt: null, syncedAt: null
    })
    await local.preferences.put({ key: 'space_role:ctx-shared', value: 'member' }, 'space_role:ctx-shared')
    await putDocument(local, {
      id: 'document-shared', spaceId: 'ctx-shared', type: 'document', title: '', body: 'Server copy', status: null, due: null, priority: false, position: null, favourite: false, labels: [], createdAt: 2, updatedAt: 2, deletedAt: null, syncedAt: null
    })
    await local.changes.add({
      id: crypto.randomUUID(),
      table: 'notes',
      itemId: 'note-local',
      timestamp: 3
    })

    await activateAccountDatabase(trackAccount('user-carry'))
    const summary = await carryOverLocalChanges()

    expect(summary).toMatchObject({ contexts: 1, notes: 1, documents: 1 })
    expect(await db.contexts.count()).toBe(1)
    expect(await db.notes.count()).toBe(1)
    expect(await db.documents.get('note-local')).toBeDefined()
    expect((await getDocument(db, 'note-local'))?.body).toBe('Comprar pan')
    expect(await db.documents.get('document-shared')).toBeUndefined()

    // The local tier stays the recovery copy.
    expect(await countLocal('contexts')).toBe(1)
    expect(await countLocal('notes')).toBe(1)

    const marker = await local.preferences.get('carried_over_user-carry')
    expect(marker).toBeDefined()
    expect(JSON.parse(marker!.value)).toMatchObject({ notes: 1 })

    // One-time: a reload must not copy again over newer account data.
    expect(await carryOverLocalChanges()).toBeNull()
  })

  it('leaves local rows without queued changes behind', async () => {
    const local = getLocalDatabase()
    await local.contexts.put({
      id: 'ctx-local',
      name: 'Life',
      color: 'blue',
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
      syncedAt: null
    } as never)
    await local.notes.put({
      id: 'note-synced',
      contextId: 'ctx-local',
      title: 'Already synced',
      content: 'Body',
      preview: 'Body',
      favourite: false,
      labels: [],
      createdAt: 2,
      updatedAt: 2,
      deletedAt: null,
      syncedAt: 2
    } as never)

    await activateAccountDatabase(trackAccount('user-no-outbox'))
    const summary = await carryOverLocalChanges()

    expect(summary).toMatchObject({ contexts: 1, notes: 0 })
    expect(await db.contexts.count()).toBe(1)
    expect(await db.notes.count()).toBe(0)
  })

  it('does not carry content that belongs to a shared Space', async () => {
    const local = getLocalDatabase()
    await local.preferences.put(
      { key: 'space_role:space-1', value: 'owner' },
      'space_role:space-1'
    )
    await local.contexts.put({
      id: 'space-1',
      name: 'Team',
      color: 'green',
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
      syncedAt: null
    } as never)
    await local.notes.put({
      id: 'note-shared',
      contextId: 'space-1',
      title: 'Shared note',
      content: 'Body',
      preview: 'Body',
      favourite: false,
      labels: [],
      createdAt: 2,
      updatedAt: 2,
      deletedAt: null,
      syncedAt: null
    } as never)
    await local.changes.add({
      id: crypto.randomUUID(),
      table: 'notes',
      itemId: 'note-shared',
      timestamp: 3
    })

    await activateAccountDatabase(trackAccount('user-shared-context'))
    const summary = await carryOverLocalChanges()

    expect(summary).toMatchObject({ notes: 0 })
    expect(await db.notes.count()).toBe(0)
  })

  it('does not carry over twice after an absorbed sign-up', async () => {
    const local = getLocalDatabase()
    await local.preferences.put(
      { key: 'absorbed_into_user-absorbed', value: '{}' },
      'absorbed_into_user-absorbed'
    )

    await activateAccountDatabase(trackAccount('user-absorbed'))
    expect(await carryOverLocalChanges()).toBeNull()
  })

  it('opens a fresh account database with every store', async () => {
    await activateAccountDatabase(trackAccount('user-stores'))

    const tables = getActiveDatabase()
      .tables.map((table) => table.name)
      .sort()
    expect(tables).toEqual(
      expect.arrayContaining([
        'changes',
        'contexts',
        'documents',
        'entries',
        'labels',
        'notes',
        'preferences',
        'space_labels',
        'spaces',
        'tasks',
        'v5_backup'
      ])
    )
  })
})

describe('offline account after a private-device sign-out', () => {
  beforeEach(() => {
    installLocalStorage()
  })

  afterEach(() => {
    forgetLastAccount()
    removeLocalStorage()
  })

  it('reopens the kept account database without a session', async () => {
    const userId = trackAccount('user-offline-restore')
    await activateAccountDatabase(userId)
    await addContext('Offline space')
    await closeAccountDatabase(userId)
    await activateLocalDatabase()

    expect(await restoreLastAccountDatabase(userId)).toBe(true)
    expect(getDatabaseScope()).toBe(userId)
    expect(await db.contexts.count()).toBe(1)
  })

  it('does not create an empty account database from a stale marker', async () => {
    rememberLastAccount('user-offline-missing')

    expect(await restoreLastAccountDatabase('user-offline-missing')).toBe(false)
    expect(getDatabaseScope()).toBeNull()
  })

  it('forgets the marker when the account copy is deleted', async () => {
    const userId = trackAccount('user-offline-forget')
    await activateAccountDatabase(userId)
    expect(getLastAccount()).toBe(userId)

    await deleteAccountDatabase(userId)
    expect(getLastAccount()).toBeNull()
  })

  it('only forgets the marker of the account being deleted', async () => {
    await activateAccountDatabase(trackAccount('user-offline-other'))
    await deleteAccountDatabase('user-offline-other')
    rememberLastAccount('user-offline-kept')

    forgetLastAccount('user-offline-other')
    expect(getLastAccount()).toBe('user-offline-kept')
  })
})
