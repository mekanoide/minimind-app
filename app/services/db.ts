import Dexie from 'dexie'
import type { MinimindDB } from '../../types/database'
import type { DocumentSummary } from '../../types/v6'
import { backfillDocuments } from './document-projection'
import { backfillSpaceLabels } from './v5-backfill'
import {
  V6_SCHEMA,
  V6_SCHEMA_VERSION,
  migrateV5ToV6,
  populateV6,
  refreshDocumentExcerpts,
  splitLegacyDocumentBodies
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
    .upgrade(async (tx) => {
      await migrateV5ToV6(tx)
      await splitLegacyDocumentBodies(tx)
      await refreshDocumentExcerpts(tx)
    })
  database.on('populate', populateV6)

  // Documents are the write path after the local-only cutover, so the v5 tables
  // no longer project into them: a legacy-page write must not overwrite an edit
  // made through the Documents store.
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
        database.document_bodies.count(),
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

const LAST_ACCOUNT_KEY = 'minimind_last_account'

function hasLocalStorage(): boolean {
  return typeof localStorage !== 'undefined'
}

/**
 * Remembers the account whose DB should be reopened when the app starts
 * without a session on a private device. The account copy is already kept on
 * disk; this marker is what makes it reachable after the sign-out reload.
 */
export function rememberLastAccount(userId: string): void {
  if (!hasLocalStorage()) return
  localStorage.setItem(LAST_ACCOUNT_KEY, userId)
}

/** The account remembered for an offline boot, or null. */
export function getLastAccount(): string | null {
  if (!hasLocalStorage()) return null
  return localStorage.getItem(LAST_ACCOUNT_KEY)
}

/**
 * Forgets the remembered account. When `userId` is given, it only clears the
 * marker if it belongs to that account, so deleting one account never forgets
 * another one.
 */
export function forgetLastAccount(userId?: string): void {
  if (!hasLocalStorage()) return
  if (userId && localStorage.getItem(LAST_ACCOUNT_KEY) !== userId) return
  localStorage.removeItem(LAST_ACCOUNT_KEY)
}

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
 *
 * The account is also remembered so a private-device sign-out can reopen it
 * on the next boot, when there is no session left.
 */
export async function activateAccountDatabase(userId: string): Promise<void> {
  if (activeUserId === userId) return

  let database = accountDatabases.get(userId)
  if (!database) {
    database = configureDatabase(accountDatabaseName(userId))
    accountDatabases.set(userId, database)
  }

  await openWithRetry(database)
  await backfillDocuments(database)
  await backfillSpaceLabels(database)
  activeDatabase = database
  activeUserId = userId
  rememberLastAccount(userId)
  notifyActiveDatabaseChange()
}

/**
 * Reopens the remembered account DB without a session (private-device logout).
 * Returns false when the copy no longer exists, so boot can fall back to the
 * local-only DB instead of materialising an empty account.
 */
export async function restoreLastAccountDatabase(userId: string): Promise<boolean> {
  if (!(await Dexie.exists(accountDatabaseName(userId)))) return false

  await activateAccountDatabase(userId)
  return true
}

/**
 * Switches back to the local-only database (shared-device logout, or a boot
 * without a restorable account copy).
 */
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
  forgetLastAccount(userId)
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
  documents: number
  spaces: number
  spaceLabels: number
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
    documents: 0,
    spaces: 0,
    spaceLabels: 0,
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

  // Documents are the write path: the v5 tables alone would leave the account
  // without the content created after the cutover.
  const documents = await localDatabase.documents.toArray()
  if (documents.length > 0) {
    await activeDatabase.documents.bulkPut(documents)
    const bodies = await localDatabase.document_bodies.bulkGet(
      documents.map((document) => document.id)
    )
    await activeDatabase.document_bodies.bulkPut(
      bodies.flatMap((body) => (body ? [body] : []))
    )
  }
  summary.documents = documents.length

  // Spaces and their Labels are the v6 tables the UI reads; the v5 copies do
  // not feed the navigation any more.
  const spaces = await localDatabase.spaces.toArray()
  if (spaces.length > 0) {
    await activeDatabase.spaces.bulkPut(spaces)
  }
  summary.spaces = spaces.length

  const spaceLabels = await localDatabase.space_labels.toArray()
  if (spaceLabels.length > 0) {
    await activeDatabase.space_labels.bulkPut(spaceLabels)
  }
  summary.spaceLabels = spaceLabels.length

  return summary
}

const CARRY_OVER_PREFIX = 'carried_over_'

export type CarryOverSummary = {
  contexts: number
  labels: number
  notes: number
  tasks: number
  lists: number
  entries: number
  documents: number
  spaces: number
  spaceLabels: number
}

/**
 * Carries the local-only content that still has queued changes into the active
 * account DB.
 *
 * `activateAccountDatabase` always starts from an empty DB, so a user who was
 * signed in on v5 and had edits still waiting in the local outbox would see
 * them vanish: nothing replays the local `changes` rows into the account DB.
 * Only the items the outbox knows about are copied (a full copy is
 * `absorbLocalContentIntoAccount`, which belongs to the first-account path);
 * rows belonging to a shared Space are skipped because the Space, not the
 * account, is their source of truth.
 *
 * Non-destructive: the local rows and the local outbox stay in place as the
 * recovery copy, and a one-time marker keeps the copy from repeating.
 */
export async function carryOverLocalChanges(): Promise<CarryOverSummary | null> {
  const userId = activeUserId
  if (!userId || activeDatabase === localDatabase) return null

  const markerKey = `${CARRY_OVER_PREFIX}${userId}`
  const seen = await localDatabase.preferences.bulkGet([
    markerKey,
    absorptionKey(userId)
  ])
  if (seen.some((row) => row !== undefined)) return null

  const preferences = await localDatabase.preferences.toArray()
  const sharedSpaceIds = new Set(
    preferences
      .filter((row) => row.key.startsWith('space_role:'))
      .map((row) => row.key.slice('space_role:'.length))
  )

  const summary: CarryOverSummary = {
    contexts: 0,
    labels: 0,
    notes: 0,
    tasks: 0,
    lists: 0,
    entries: 0,
    documents: 0,
    spaces: 0,
    spaceLabels: 0
  }

  const inSharedSpace = (row: unknown): boolean => {
    if (typeof row !== 'object' || row === null || !('contextId' in row)) {
      return false
    }
    const contextId = row.contextId
    return typeof contextId === 'string' && sharedSpaceIds.has(contextId)
  }

  const contexts = await localDatabase.contexts.toArray()
  if (contexts.length > 0) {
    await activeDatabase.contexts.bulkPut(contexts)
  }
  summary.contexts = contexts.length

  const labels = (await localDatabase.labels.toArray()).filter(
    (row) => !inSharedSpace(row)
  )
  if (labels.length > 0) {
    await activeDatabase.labels.bulkPut(labels)
  }
  summary.labels = labels.length

  const queued = await localDatabase.changes.toArray()
  const queuedIds = new Map<string, Set<string>>()
  for (const change of queued) {
    const ids = queuedIds.get(change.table) ?? new Set<string>()
    ids.add(change.itemId)
    queuedIds.set(change.table, ids)
  }

  for (const table of ['notes', 'tasks', 'lists', 'entries'] as const) {
    const ids = [...(queuedIds.get(table) ?? [])]
    if (ids.length === 0) continue
    const rows = await localDatabase
      .table<Record<string, unknown>>(table)
      .bulkGet(ids)
    const present = rows.filter(
      (row): row is Record<string, unknown> =>
        row !== undefined && !inSharedSpace(row)
    )
    if (present.length > 0) {
      await activeDatabase.table<Record<string, unknown>>(table).bulkPut(present)
    }
    summary[table] = present.length
  }

  await localDatabase.preferences.put(
    { key: markerKey, value: JSON.stringify(summary) },
    markerKey
  )

  // Documents are the write path; a shared Space's content is the server's,
  // so only the Documents behind the carried v5 rows travel with them.
  const carriedIds = (['notes', 'tasks', 'lists', 'entries'] as const).flatMap(
    (table) => [...(queuedIds.get(table) ?? [])]
  )
  const documents = (await localDatabase.documents.bulkGet(carriedIds)).filter(
    (document): document is DocumentSummary =>
      document !== undefined && !sharedSpaceIds.has(document.spaceId)
  )
  if (documents.length > 0) {
    await activeDatabase.documents.bulkPut(documents)
    const bodies = await localDatabase.document_bodies.bulkGet(
      documents.map((document) => document.id)
    )
    await activeDatabase.document_bodies.bulkPut(
      bodies.flatMap((body) => (body ? [body] : []))
    )
  }
  summary.documents = documents.length

  const spaces = (await localDatabase.spaces.toArray()).filter(
    (space) => !sharedSpaceIds.has(space.id)
  )
  if (spaces.length > 0) {
    await activeDatabase.spaces.bulkPut(spaces)
  }
  summary.spaces = spaces.length

  const spaceLabels = (await localDatabase.space_labels.toArray()).filter(
    (label) => !sharedSpaceIds.has(label.spaceId)
  )
  if (spaceLabels.length > 0) {
    await activeDatabase.space_labels.bulkPut(spaceLabels)
  }
  summary.spaceLabels = spaceLabels.length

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

// Opening happens at module import, before Vue mounts: an error here leaves
// the app on its loading template forever. Say what happened and how to fix it
// instead — the app still cannot run without a DB, so the error is rethrown.
try {
  await openWithRetry(localDatabase)
} catch (error) {
  console.error('[minimind] Failed to open the local database', error)
  if (typeof document !== 'undefined') {
    document.body.innerHTML =
      '<main style="font-family:system-ui;max-width:32rem;margin:4rem auto;padding:0 1rem">' +
      '<h1 style="font-size:1.25rem">Minimind could not open its local database</h1>' +
      '<p>The browser refused to open the storage, usually because it is full or blocked. ' +
      'Free up space (or allow site data) and reload.</p>' +
      '<button onclick="location.reload()">Reload</button></main>'
  }
  throw error
}

// Fill the Documents a pre-cutover build never projected. Add-only: an edit
// made through the Documents store must survive, and a failure here must not
// block the app.
try {
  await backfillDocuments(localDatabase)
  await backfillSpaceLabels(localDatabase)
} catch (error) {
  console.warn('[minimind] Failed to backfill the local Documents', error)
}

