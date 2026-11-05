import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it } from 'vite-plus/test'
import {
  V6_MIGRATION_COMPLETED_KEY,
  V6_MIGRATION_SUMMARY_KEY,
  V6_SCHEMA,
  V6_SCHEMA_VERSION,
  migrateV5ToV6,
  populateV6
} from '../../app/utils/v6-upgrade'
import type { MinimindDB } from '../../types/database'
import type { V6MigrationSummary } from '../../types/v6'
import {
  V5_SCHEMA,
  V5_SCHEMA_VERSION,
  createV5Database
} from '../fixtures/v5-database'
import { v5Rows } from '../fixtures/v5-rows'

const openDatabases: MinimindDB[] = []

afterEach(async () => {
  for (const db of openDatabases.splice(0)) {
    db.close()
    await Dexie.delete(db.name)
  }
})

async function upgradeFixture(): Promise<{ db: MinimindDB; name: string }> {
  const v5 = await createV5Database()
  const name = v5.name
  await v5.close()

  const db = new Dexie(name) as MinimindDB
  db.version(V5_SCHEMA_VERSION).stores(V5_SCHEMA)
  db.version(V6_SCHEMA_VERSION).stores(V6_SCHEMA).upgrade(migrateV5ToV6)
  await db.open()
  openDatabases.push(db)

  return { db, name }
}

describe('v5 → v6 Dexie upgrade', () => {
  it('creates Spaces, Documents and labels with every v5 row accounted for', async () => {
    const { db } = await upgradeFixture()

    expect(await db.spaces.count()).toBe(v5Rows.contexts.length)
    expect(await db.documents.count()).toBe(
      v5Rows.notes.length +
        v5Rows.tasks.length +
        v5Rows.lists.length +
        v5Rows.entries.length
    )
    expect(await db.space_labels.count()).toBe(v5Rows.labels.length)
  })

  it('marks exactly one active Space as the default', async () => {
    const { db } = await upgradeFixture()
    const spaces = await db.spaces.toArray()

    expect(spaces.filter((space) => space.isDefault).map((space) => space.id)).toEqual(
      ['ctx-life']
    )
  })

  it('preserves ids, soft deletes and timestamps', async () => {
    const { db } = await upgradeFixture()

    for (const context of v5Rows.contexts) {
      const space = await db.spaces.get(context.id)
      expect(space).toMatchObject({
        id: context.id,
        name: context.name,
        color: context.color,
        position: context.position,
        createdAt: context.createdAt,
        updatedAt: context.updatedAt,
        deletedAt: context.deletedAt,
        syncedAt: context.syncedAt
      })
    }

    const deletedNote = await db.documents.get('note-deleted')
    expect(deletedNote?.deletedAt).toBe(
      v5Rows.notes.find((note) => note.id === 'note-deleted')?.deletedAt
    )
  })

  it('maps notes, tasks, lists and entries into Documents', async () => {
    const { db } = await upgradeFixture()

    expect(await db.documents.get('note-welcome')).toMatchObject({
      spaceId: 'ctx-life',
      title: 'Welcome',
      body: '# Welcome\n\nYour first note.',
      favourite: true,
      labels: ['lbl-focus']
    })

    expect(await db.documents.get('note-untitled')).toMatchObject({
      title: '',
      body: 'Captured without a title.'
    })

    expect(await db.documents.get('task-plan')).toMatchObject({
      spaceId: 'ctx-work',
      title: 'Plan the migration',
      body: 'Break the v6 migration into tickets.',
      status: 'todo',
      priority: 'high',
      position: 0
    })

    expect(await db.documents.get('task-done')).toMatchObject({
      status: 'done',
      deletedAt: v5Rows.tasks.find((task) => task.id === 'task-done')?.deletedAt
    })

    expect(await db.documents.get('list-groceries')).toMatchObject({
      title: 'Groceries',
      body: [
        '- [ ] Milk \\[2L\\]',
        '  - Oat \\*or\\* dairy',
        '- [x] Bread',
        '  - Wholegrain',
        '  - https://example.com/bread'
      ].join('\n')
    })

    expect(await db.documents.get('entry-today')).toMatchObject({
      title: '',
      body: 'Today I restarted the v6 implementation.'
    })
  })

  it('moves labels to their Space without leaving a v5 contextId', async () => {
    const { db } = await upgradeFixture()
    const focus = await db.space_labels.get('lbl-focus')

    expect(focus).toMatchObject({ spaceId: 'ctx-work', name: 'focus' })
    expect(focus && 'contextId' in focus).toBe(false)
  })

  it('copies every v5 content store into v5_backup before switching', async () => {
    const { db } = await upgradeFixture()

    expect(await db.v5_backup.get('notes')).toMatchObject({
      table: 'notes',
      rows: expect.any(Array)
    })
    expect((await db.v5_backup.get('notes'))?.rows).toHaveLength(
      v5Rows.notes.length
    )
    expect((await db.v5_backup.get('references'))?.rows).toHaveLength(
      v5Rows.references.length
    )
    expect((await db.v5_backup.get('changes'))?.rows).toHaveLength(
      v5Rows.changes.length
    )
  })

  it('leaves the v5 tables and outbox intact for the synced migration', async () => {
    const { db } = await upgradeFixture()

    expect(await db.notes.count()).toBe(v5Rows.notes.length)
    expect(await db.labels.count()).toBe(v5Rows.labels.length)
    expect(await db.contexts.count()).toBe(v5Rows.contexts.length)
    expect(await db.changes.count()).toBe(v5Rows.changes.length)
    expect(await db.preferences.count()).toBe(v5Rows.preferences.length + 2)
  })

  it('writes the completion marker and a summary', async () => {
    const { db } = await upgradeFixture()

    expect(
      (await db.preferences.get(V6_MIGRATION_COMPLETED_KEY))?.value
    ).toBe('1')

    const raw = (await db.preferences.get(V6_MIGRATION_SUMMARY_KEY))?.value
    const summary = JSON.parse(raw ?? '{}') as V6MigrationSummary

    expect(summary).toMatchObject({
      spaces: v5Rows.contexts.length,
      documents: {
        notes: v5Rows.notes.length,
        tasks: v5Rows.tasks.length,
        lists: v5Rows.lists.length,
        entries: v5Rows.entries.length,
        total:
          v5Rows.notes.length +
          v5Rows.tasks.length +
          v5Rows.lists.length +
          v5Rows.entries.length
      },
      labels: v5Rows.labels.length,
      skippedReferences: v5Rows.references.length,
      orphanDocuments: 0,
      orphanLabels: 0
    })
  })

  it('is idempotent when the upgrade helper runs again', async () => {
    const { db } = await upgradeFixture()
    const before = await db.documents.count()

    await db.transaction(
      'rw',
      db.spaces,
      db.documents,
      db.space_labels,
      db.v5_backup,
      db.preferences,
      async (tx) => {
        await migrateV5ToV6(tx)
      }
    )

    expect(await db.documents.count()).toBe(before)
    expect(await db.spaces.count()).toBe(v5Rows.contexts.length)
  })

  it('marks a brand-new database as ready without running the transform', async () => {
    const name = `minimind-v6-fresh-${crypto.randomUUID()}`
    const db = new Dexie(name) as MinimindDB
    db.version(V5_SCHEMA_VERSION).stores(V5_SCHEMA)
    db.version(V6_SCHEMA_VERSION).stores(V6_SCHEMA)
    db.on('populate', populateV6)
    await db.open()
    openDatabases.push(db)

    expect(
      (await db.preferences.get(V6_MIGRATION_COMPLETED_KEY))?.value
    ).toBe('1')
    expect(await db.spaces.count()).toBe(0)

    const raw = (await db.preferences.get(V6_MIGRATION_SUMMARY_KEY))?.value
    expect(JSON.parse(raw ?? '{}')).toMatchObject({
      spaces: 0,
      documents: { total: 0 }
    })
  })

  it('does not duplicate rows when the database is reopened', async () => {
    const { db, name } = await upgradeFixture()
    await db.close()

    const reopened = new Dexie(name) as MinimindDB
    reopened.version(V5_SCHEMA_VERSION).stores(V5_SCHEMA)
    reopened.version(V6_SCHEMA_VERSION).stores(V6_SCHEMA).upgrade(migrateV5ToV6)
    await reopened.open()

    expect(await reopened.documents.count()).toBe(9)
    expect(await reopened.spaces.count()).toBe(3)

    await reopened.close()
  })
})
