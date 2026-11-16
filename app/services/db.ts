import Dexie from 'dexie'
import type { MinimindDB } from '../../types/database'
import {
  V6_SCHEMA,
  V6_SCHEMA_VERSION,
  migrateV5ToV6,
  populateV6
} from '../utils/v6-upgrade'

/** The anonymous tier: local-only content, never deleted by account actions. */
export const LOCAL_DATABASE_NAME = 'minimind'

/** Account-scoped database name (ticket 13). */
export function accountDatabaseName(userId: string): string {
  return `${LOCAL_DATABASE_NAME}-account-${userId}`
}

const MAX_OPEN_RETRIES = 3
const RETRY_DELAY_MS = 300

/**
 * Applies the full schema (v5 stores, v6 stores and the v5 upgrade) to a new
 * Dexie instance. The local-only DB and every account DB share it, so both
 * migrate identically.
 */
function configureDatabase(name: string): MinimindDB {
  const database = new Dexie(name) as MinimindDB

  database.version(7).stores({
    notes: '++id, contextSlot, deletedAt, syncedAt, [contextSlot+deletedAt]',
    lists: '++id, contextSlot, deletedAt, syncedAt, [contextSlot+deletedAt]',
    contexts: '++id, slot, deletedAt, syncedAt',
    labels: '++id, contextSlot, deletedAt, syncedAt, [contextSlot+deletedAt]',
    tasks: '++id, contextSlot, deletedAt, syncedAt, [contextSlot+deletedAt]',
    references: '++id, name, deletedAt, syncedAt',
    preferences: '++key',
    changes: '++id, [table+itemId], timestamp'
  })

  database
    .version(8)
    .stores({
      notes:
        '++id, contextSlot, contextId, deletedAt, syncedAt, [contextId+deletedAt]',
      lists:
        '++id, contextSlot, contextId, deletedAt, syncedAt, [contextId+deletedAt]',
      contexts: '++id, slot, deletedAt, syncedAt',
      labels:
        '++id, contextSlot, contextId, deletedAt, syncedAt, [contextId+deletedAt]',
      tasks:
        '++id, contextSlot, contextId, deletedAt, syncedAt, [contextId+deletedAt]',
      references: '++id, name, deletedAt, syncedAt',
      preferences: '++key',
      changes: '++id, [table+itemId], timestamp'
    })
    .upgrade(async (tx) => {
      // Build a map of slot → context id from existing contexts.
      // For each content item, set contextId from the matching context by slot.
      // Items whose slot has no matching context get contextId = '' (not silently lost).
      const contexts = await tx.table('contexts').toArray()
      const slotToId = new Map<number, string>(
        contexts.map((c: { slot: number; id: string }) => [c.slot, c.id])
      )

      for (const table of ['notes', 'tasks', 'lists', 'labels']) {
        const items = await tx.table(table).toArray()
        for (const item of items) {
          const contextId = slotToId.get(item.contextSlot) ?? null
          await tx.table(table).update(item.id, { contextId })
        }
      }
    })

  database.version(9).upgrade(async (tx) => {
    // Delete orphaned labels (no valid contextId) — labels not yet in production
    const labels = await tx.table('labels').toArray()
    for (const label of labels) {
      if (!label.contextId) {
        await tx.table('labels').delete(label.id)
      }
    }
  })

  database.version(10).stores({
    notes:
      '++id, contextSlot, contextId, deletedAt, syncedAt, [contextId+deletedAt]',
    lists:
      '++id, contextSlot, contextId, deletedAt, syncedAt, [contextId+deletedAt]',
    contexts: '++id, slot, deletedAt, syncedAt',
    labels:
      '++id, contextSlot, contextId, deletedAt, syncedAt, [contextId+deletedAt]',
    tasks:
      '++id, contextSlot, contextId, deletedAt, syncedAt, [contextId+deletedAt]',
    entries:
      '++id, contextSlot, contextId, deletedAt, syncedAt, [contextId+deletedAt]',
    references: '++id, name, deletedAt, syncedAt',
    preferences: '++key',
    changes: '++id, [table+itemId], timestamp'
  })

  database.version(11).stores({
    notes: '++id, contextId, deletedAt, syncedAt, [contextId+deletedAt]',
    lists: '++id, contextId, deletedAt, syncedAt, [contextId+deletedAt]',
    contexts: '++id, deletedAt, syncedAt',
    labels: '++id, contextId, deletedAt, syncedAt, [contextId+deletedAt]',
    tasks: '++id, contextId, deletedAt, syncedAt, [contextId+deletedAt]',
    entries: '++id, contextId, deletedAt, syncedAt, [contextId+deletedAt]',
    references: '++id, name, deletedAt, syncedAt',
    preferences: '++key',
    changes: '++id, [table+itemId], timestamp'
  })

  // v6 adds Spaces/Documents/space labels next to the v5 stores. The v5 UI
  // keeps reading its own tables until the account conversion switches over.
  database
    .version(V6_SCHEMA_VERSION)
    .stores(V6_SCHEMA)
    .upgrade(migrateV5ToV6)
  database.on('populate', populateV6)

  return database
}

/**
 * Opens a database with retry logic to handle Chrome's transient IndexedDB
 * `UnknownError`. When the error occurs Dexie closes the DB internally, so
 * each retry calls `open()` to get a fresh connection.
 */
export async function openWithRetry(
  database: MinimindDB
): Promise<void> {
  for (let attempt = 1; attempt <= MAX_OPEN_RETRIES; attempt++) {
    try {
      if (!database.isOpen()) {
        await database.open()
      }
      await Promise.all([
        database.notes.count(),
        database.lists.count(),
        database.contexts.count(),
        database.labels.count(),
        database.tasks.count(),
        database.entries.count(),
        database.changes.count(),
        database.preferences.count(),
        database.spaces.count(),
        database.documents.count(),
        database.space_labels.count()
      ])
      return
    } catch (error) {
      console.warn(
        `[minimind] DB open attempt ${attempt}/${MAX_OPEN_RETRIES} failed:`,
        error
      )
      if (attempt < MAX_OPEN_RETRIES) {
        const { promise, resolve } = Promise.withResolvers<unknown>()
        setTimeout(resolve, RETRY_DELAY_MS * attempt)
        await promise
      } else {
        throw error
      }
    }
  }
}

const localDatabase = configureDatabase(LOCAL_DATABASE_NAME)
const accountDatabases = new Map<string, MinimindDB>()

let activeDatabase: MinimindDB = localDatabase
let activeUserId: string | null = null

/**
 * Listeners told whenever the active database changes.
 *
 * A Dexie `liveQuery` observes the database instance it was created on, so a
 * subscription made before a switch goes silent for good while the app keeps
 * reading and writing the new one: the UI stops updating until something
 * re-subscribes it. Every live query goes through `dbLiveQuery`, which listens
 * here and rebinds.
 */
const activeDatabaseListeners = new Set<() => void>()

/** Notifies `listener` on every switch until the returned function is called. */
export function onActiveDatabaseChange(listener: () => void): () => void {
  activeDatabaseListeners.add(listener)
  return () => {
    activeDatabaseListeners.delete(listener)
  }
}

function notifyActiveDatabaseChange(): void {
  // A listener may unsubscribe on the way out: iterate over a snapshot.
  for (const listener of Array.from(activeDatabaseListeners)) {
    try {
      listener()
    } catch (error) {
      console.warn('[minimind] database change listener failed:', error)
    }
  }
}

/** The signed-in account whose DB is active, or `null` for the local-only DB. */
export function getDatabaseScope(): string | null {
  return activeUserId
}

/** The database every store and service must read and write. */
export function getActiveDatabase(): MinimindDB {
  return activeDatabase
}

/** The anonymous-tier database, always available and never deleted here. */
export function getLocalDatabase(): MinimindDB {
  return localDatabase
}

/**
 * Opens (or reuses) an account DB and makes it active. Account DBs start
 * empty; they never inherit the local-only content implicitly.
 */
export async function activateAccountDatabase(userId: string): Promise<void> {
  if (activeUserId === userId) return

  let database = accountDatabases.get(userId)
  if (!database) {
    database = configureDatabase(accountDatabaseName(userId))
    accountDatabases.set(userId, database)
  }

  await openWithRetry(database)
  activeDatabase = database
  activeUserId = userId
  notifyActiveDatabaseChange()
}

/** Switches back to the local-only database (logout, app start signed out). */
export async function activateLocalDatabase(): Promise<void> {
  const changed = activeUserId !== null
  await openWithRetry(localDatabase)
  activeDatabase = localDatabase
  activeUserId = null
  if (changed) notifyActiveDatabaseChange()
}

/**
 * Closes an account DB but keeps its data on disk (personal-device logout).
 */
export async function closeAccountDatabase(userId: string): Promise<void> {
  const database = accountDatabases.get(userId)
  if (!database) return

  database.close()
  accountDatabases.delete(userId)
  if (activeDatabase === database) {
    activeDatabase = localDatabase
    activeUserId = null
    notifyActiveDatabaseChange()
  }
}

/**
 * Deletes an account DB and all its local data (shared-device logout and
 * account deletion). The local-only DB is never touched.
 */
export async function deleteAccountDatabase(userId: string): Promise<void> {
  await closeAccountDatabase(userId)
  await Dexie.delete(accountDatabaseName(userId))
}

const CONTENT_TABLES = [
  'contexts',
  'labels',
  'notes',
  'tasks',
  'lists',
  'entries'
] as const

export type AbsorptionSummary = {
  contexts: number
  labels: number
  notes: number
  tasks: number
  lists: number
  entries: number
  preferences: number
  absorbedAt: number
}

function absorptionKey(userId: string): string {
  return `absorbed_into_${userId}`
}

/**
 * Copies the anonymous local content into a freshly created account DB.
 * Non-destructive: the local-only rows stay in place (the user can still get
 * them back after logout), and the account DB is never populated twice
 * because the local DB records a one-time marker.
 */
export async function absorbLocalContentIntoAccount(): Promise<AbsorptionSummary | null> {
  const userId = activeUserId
  if (!userId || activeDatabase === localDatabase) return null

  const existing = await localDatabase.preferences.get(absorptionKey(userId))
  if (existing) return null

  const summary: AbsorptionSummary = {
    contexts: 0,
    labels: 0,
    notes: 0,
    tasks: 0,
    lists: 0,
    entries: 0,
    preferences: 0,
    absorbedAt: Date.now()
  }

  for (const tableName of CONTENT_TABLES) {
    const rows = await localDatabase
      .table<Record<string, unknown>>(tableName)
      .toArray()
    if (rows.length > 0) {
      await activeDatabase
        .table<Record<string, unknown>>(tableName)
        .bulkPut(rows)
    }
    summary[tableName] = rows.length
  }

  const preferences = await localDatabase.preferences.toArray()
  const copiedPreferences = preferences.filter(
    (row) =>
      !row.key.startsWith('absorbed_into_') && !row.key.startsWith('v6_')
  )
  if (copiedPreferences.length > 0) {
    await activeDatabase.preferences.bulkPut(copiedPreferences)
  }
  summary.preferences = copiedPreferences.length

  await localDatabase.preferences.put(
    { key: absorptionKey(userId), value: JSON.stringify(summary) },
    absorptionKey(userId)
  )

  return summary
}

/**
 * Dexie proxy that always targets the active database. Existing stores and
 * services keep importing `db` while the scope changes underneath.
 */
export const db = new Proxy({} as MinimindDB, {
  get(_target, property) {
    const database = getActiveDatabase()
    const value = Reflect.get(database, property, database)
    return typeof value === 'function' ? value.bind(database) : value
  },
  set(_target, property, value) {
    return Reflect.set(getActiveDatabase(), property, value)
  },
  has(_target, property) {
    return property in getActiveDatabase()
  },
  ownKeys() {
    return Reflect.ownKeys(getActiveDatabase())
  },
  getOwnPropertyDescriptor(_target, property) {
    return Reflect.getOwnPropertyDescriptor(getActiveDatabase(), property)
  }
})

await openWithRetry(localDatabase)
