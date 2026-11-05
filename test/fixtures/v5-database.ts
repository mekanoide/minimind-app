import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import type { MinimindDB } from '../../types/database'
import { v5Rows } from './v5-rows'

/**
 * Builds a real schema-version-11 Dexie database over fake-indexeddb and seeds
 * it with every v5 store. The schema mirrors `app/services/db.ts`; migration
 * tests run their `.upgrade()` against this fixture and assert that ids,
 * counts and edge cases survive.
 */

export const V5_SCHEMA_VERSION = 11

export const V5_SCHEMA = {
  notes: '++id, contextId, deletedAt, syncedAt, [contextId+deletedAt]',
  lists: '++id, contextId, deletedAt, syncedAt, [contextId+deletedAt]',
  contexts: '++id, deletedAt, syncedAt',
  labels: '++id, contextId, deletedAt, syncedAt, [contextId+deletedAt]',
  tasks: '++id, contextId, deletedAt, syncedAt, [contextId+deletedAt]',
  entries: '++id, contextId, deletedAt, syncedAt, [contextId+deletedAt]',
  references: '++id, name, deletedAt, syncedAt',
  preferences: '++key',
  changes: '++id, [table+itemId], timestamp'
}

function defaultName(): string {
  return `minimind-v5-fixture-${crypto.randomUUID()}`
}

export async function createV5Database(name = defaultName()): Promise<MinimindDB> {
  await Dexie.delete(name)

  const db = new Dexie(name) as MinimindDB
  db.version(V5_SCHEMA_VERSION).stores(V5_SCHEMA)

  await db.open()

  await db.transaction(
    'rw',
    [
      db.contexts,
      db.labels,
      db.notes,
      db.tasks,
      db.lists,
      db.entries,
      db.table('references'),
      db.preferences,
      db.changes
    ],
    async () => {
      await db.contexts.bulkPut(v5Rows.contexts)
      await db.labels.bulkPut(v5Rows.labels)
      await db.notes.bulkPut(v5Rows.notes)
      await db.tasks.bulkPut(v5Rows.tasks)
      await db.lists.bulkPut(v5Rows.lists)
      await db.entries.bulkPut(v5Rows.entries)
      await db.table('references').bulkPut(v5Rows.references)
      await db.preferences.bulkPut(v5Rows.preferences)
      await db.table('changes').bulkPut(v5Rows.changes)
    }
  )

  return db
}
