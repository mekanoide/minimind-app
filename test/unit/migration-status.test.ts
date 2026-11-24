import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it } from 'vite-plus/test'
import type { MinimindDB } from '../../types/database'
import {
  dismissMigrationSummary,
  readMigrationSummary,
  shouldShowMigrationSummary,
  verifyMigration
} from '../../app/services/migration-status'
import {
  V6_SCHEMA,
  V6_SCHEMA_VERSION,
  migrateV5ToV6,
  populateV6
} from '../../app/utils/v6-upgrade'
import {
  V5_SCHEMA,
  V5_SCHEMA_VERSION,
  createV5Database
} from '../fixtures/v5-database'
import { v5Rows } from '../fixtures/v5-rows'

const openDatabases: MinimindDB[] = []

afterEach(async () => {
  for (const database of openDatabases.splice(0)) {
    database.close()
    await Dexie.delete(database.name)
  }
})

async function upgradeFixture(): Promise<MinimindDB> {
  const v5 = await createV5Database()
  const name = v5.name
  await v5.close()

  const database = new Dexie(name) as MinimindDB
  database.version(V5_SCHEMA_VERSION).stores(V5_SCHEMA)
  database.version(V6_SCHEMA_VERSION).stores(V6_SCHEMA).upgrade(migrateV5ToV6)
  await database.open()
  openDatabases.push(database)
  return database
}

async function freshFixture(): Promise<MinimindDB> {
  const database = new Dexie(
    `minimind-migration-status-fresh-${crypto.randomUUID()}`
  ) as MinimindDB
  database.version(V5_SCHEMA_VERSION).stores(V5_SCHEMA)
  database.version(V6_SCHEMA_VERSION).stores(V6_SCHEMA)
  database.on('populate', populateV6)
  await database.open()
  openDatabases.push(database)
  return database
}

const documentCount =
  v5Rows.notes.length +
  v5Rows.tasks.length +
  v5Rows.lists.length +
  v5Rows.entries.length

describe('migration summary verification', () => {
  it('matches the upgrade-time counts', async () => {
    const database = await upgradeFixture()

    const verification = await verifyMigration(database)

    expect(verification.ok).toBe(true)
    expect(verification.summary).toMatchObject({
      spaces: v5Rows.contexts.length,
      labels: v5Rows.labels.length,
      documents: { total: documentCount }
    })
    expect(verification.actual).toEqual({
      spaces: v5Rows.contexts.length,
      documents: documentCount,
      labels: v5Rows.labels.length
    })
    expect(verification.missing).toEqual([])
    expect(verification.extra).toEqual([])
  })

  it('reports missing rows as a failure', async () => {
    const database = await upgradeFixture()
    await database.documents.delete(v5Rows.notes[0]!.id)

    const verification = await verifyMigration(database)

    expect(verification.ok).toBe(false)
    expect(verification.missing).toEqual([
      { metric: 'documents', expected: documentCount, actual: documentCount - 1 }
    ])
  })

  it('treats rows added after the upgrade as growth, not loss', async () => {
    const database = await upgradeFixture()
    const existing = await database.documents.get(v5Rows.notes[0]!.id)
    await database.documents.put({
      ...existing!,
      id: 'added-after-upgrade',
      title: 'Added later'
    })

    const verification = await verifyMigration(database)

    expect(verification.ok).toBe(true)
    expect(verification.extra).toEqual([
      { metric: 'documents', expected: documentCount, actual: documentCount + 1 }
    ])
  })

  it('shows the notice for a real upgrade and hides it for a fresh install', async () => {
    const upgraded = await upgradeFixture()
    const fresh = await freshFixture()

    expect(await shouldShowMigrationSummary(upgraded)).toBe(true)
    expect(await shouldShowMigrationSummary(fresh)).toBe(false)
  })

  it('dismisses the notice by deleting the summary', async () => {
    const database = await upgradeFixture()

    await dismissMigrationSummary(database)

    expect(await readMigrationSummary(database)).toBeNull()
    expect(await shouldShowMigrationSummary(database)).toBe(false)
  })

  it('fails verification when the summary is missing', async () => {
    const database = await upgradeFixture()
    await dismissMigrationSummary(database)

    const verification = await verifyMigration(database)

    expect(verification.summary).toBeNull()
    expect(verification.ok).toBe(false)
  })
})
