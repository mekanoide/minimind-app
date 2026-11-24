import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it } from 'vite-plus/test'
import type * as DbModule from '../../app/services/db'
import { createV5Database } from '../fixtures/v5-database'
import { v5Rows } from '../fixtures/v5-rows'

/**
 * The production upgrade path for a user who is already signed in on 5.4.4:
 *
 * 1. their `minimind` DB is a v5 schema with an outbox of unsynced edits,
 * 2. the v6 app opens it (Dexie runs `migrateV5ToV6` at import time),
 * 3. `init.client` activates the account DB and carries the outbox over.
 *
 * Nothing here may delete a row: the local tier is the recovery copy until the
 * upload lands, and the server copy is untouched by the client upgrade.
 */

const USER_ID = 'user-retention'
const accounts: string[] = []

let dbModule: typeof DbModule | null = null

/**
 * `app/services/db` opens the local DB while its module body runs, so it cannot
 * be imported statically: the v5 fixture has to exist first. That import-time
 * open is exactly what this test exercises.
 */
async function openAsProductionWould(): Promise<typeof DbModule> {
  const v5 = await createV5Database('minimind')
  await v5.close()

  dbModule = await import('../../app/services/db')
  accounts.push(USER_ID)
  return dbModule
}

afterEach(async () => {
  if (!dbModule) {
    await Dexie.delete('minimind')
    return
  }
  await dbModule.activateLocalDatabase()
  for (const userId of accounts.splice(0)) {
    await dbModule.deleteAccountDatabase(userId)
  }
  await Dexie.delete(dbModule.getLocalDatabase().name)
  dbModule = null
})

describe('upgrading a signed-in v5 user', () => {
  it('keeps every v5 row and its v6 copy', async () => {
    const { getLocalDatabase } = await openAsProductionWould()
    const local = getLocalDatabase()

    // The v5 stores are never rewritten by the upgrade: they are the copy the
    // user (and a support recovery) can still fall back on.
    expect(await local.contexts.count()).toBe(v5Rows.contexts.length)
    expect(await local.notes.count()).toBe(v5Rows.notes.length)
    expect(await local.tasks.count()).toBe(v5Rows.tasks.length)
    expect(await local.lists.count()).toBe(v5Rows.lists.length)
    expect(await local.entries.count()).toBe(v5Rows.entries.length)
    expect(await local.labels.count()).toBe(v5Rows.labels.length)
    expect(await local.changes.count()).toBe(v5Rows.changes.length)

    // And nothing was duplicated into the retired backup store.
    expect(await local.v5_backup.count()).toBe(0)

    // The v6 mirror accounts for every row, ids included.
    expect(await local.spaces.count()).toBe(v5Rows.contexts.length)
    expect(await local.documents.count()).toBe(
      v5Rows.notes.length +
        v5Rows.tasks.length +
        v5Rows.lists.length +
        v5Rows.entries.length
    )
    expect(await local.space_labels.count()).toBe(v5Rows.labels.length)
    for (const note of v5Rows.notes) {
      expect(await local.documents.get(note.id)).toMatchObject({
        spaceId: note.contextId
      })
    }
  })

  it('carries every queued edit into the account DB without deleting anything', async () => {
    const { activateAccountDatabase, carryOverLocalChanges, db, getLocalDatabase } =
      await openAsProductionWould()
    const local = getLocalDatabase()

    await activateAccountDatabase(USER_ID)
    const summary = await carryOverLocalChanges()

    // Everything the outbox knows about reaches the account DB, which is where
    // the first sync uploads from.
    const queuedNotes = v5Rows.changes.filter((change) => change.table === 'notes')
    const queuedTasks = v5Rows.changes.filter((change) => change.table === 'tasks')
    expect(summary).toMatchObject({
      contexts: v5Rows.contexts.length,
      notes: queuedNotes.length,
      tasks: queuedTasks.length
    })
    for (const change of [...queuedNotes, ...queuedTasks]) {
      expect(await db[change.table].get(change.itemId)).toBeDefined()
    }
    expect(await db.contexts.count()).toBe(v5Rows.contexts.length)

    // The account DB holds only the carried rows, and the Document mirror
    // accounts for exactly those rows.
    const carriedDocuments =
      (summary?.notes ?? 0) +
      (summary?.tasks ?? 0) +
      (summary?.lists ?? 0) +
      (summary?.entries ?? 0)
    expect(await db.documents.count()).toBe(carriedDocuments)

    // Nothing was removed from the local tier, outbox included.
    expect(await local.notes.count()).toBe(v5Rows.notes.length)
    expect(await local.tasks.count()).toBe(v5Rows.tasks.length)
    expect(await local.changes.count()).toBe(v5Rows.changes.length)
    expect(await local.contexts.count()).toBe(v5Rows.contexts.length)
  })

  it('loses nothing when the account DB is re-activated on the next boot', async () => {
    const module = await openAsProductionWould()
    const { activateAccountDatabase, carryOverLocalChanges, db, getLocalDatabase } = module
    const local = getLocalDatabase()

    await activateAccountDatabase(USER_ID)
    const first = await carryOverLocalChanges()
    const notes = await db.notes.count()

    // A reload: same id activates the same DB, the marker stops a second copy.
    await activateAccountDatabase(USER_ID)
    expect(await carryOverLocalChanges()).toBeNull()
    expect(await db.notes.count()).toBe(notes)
    // The recovery copy still holds every original row plus the marker.
    expect(await local.notes.count()).toBe(v5Rows.notes.length)
    expect(first).not.toBeNull()
  })
})
