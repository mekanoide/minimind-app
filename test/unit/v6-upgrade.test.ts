import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it } from 'vite-plus/test'
import {
  V6_MIGRATION_COMPLETED_KEY,
  V6_MIGRATION_SUMMARY_KEY,
  V6_SCHEMA,
  V6_SCHEMA_VERSION,
  migrateV5ToV6,
  normalizeDocumentPriorities,
  populateV6,
  refreshDocumentExcerpts,
  splitLegacyDocumentBodies
} from '../../app/utils/v6-upgrade'
import type { MinimindDB } from '../../types/database'
import type { V6MigrationSummary } from '../../types/v6'
import { DOCUMENT_EXCERPT_LENGTH } from '../../app/utils/document-excerpt'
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

async function bodyOf(db: MinimindDB, id: string): Promise<string | undefined> {
  return (await db.document_bodies.get(id))?.body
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
      type: 'document',
      title: 'Welcome',
      excerpt: '# Welcome\n\nYour first note.',
      favourite: true,
      labels: ['lbl-focus']
    })
    expect(await bodyOf(db, 'note-welcome')).toBe(
      '# Welcome\n\nYour first note.'
    )

    expect(await db.documents.get('note-untitled')).toMatchObject({
      title: '',
      excerpt: 'Captured without a title.'
    })
    expect(await bodyOf(db, 'note-untitled')).toBe(
      'Captured without a title.'
    )

    expect(await db.documents.get('task-plan')).toMatchObject({
      spaceId: 'ctx-work',
      type: 'task',
      title: 'Plan the migration',
      excerpt: 'Break the v6 migration into tickets.',
      status: 'todo',
      priority: true,
      position: 0
    })
    expect(await bodyOf(db, 'task-plan')).toBe(
      'Break the v6 migration into tickets.'
    )

    expect(await db.documents.get('task-done')).toMatchObject({
      status: 'done',
      deletedAt: v5Rows.tasks.find((task) => task.id === 'task-done')?.deletedAt
    })

    expect(await db.documents.get('list-groceries')).toMatchObject({
      type: 'document',
      title: 'Groceries'
    })
    expect(await bodyOf(db, 'list-groceries')).toBe(
      [
        '- [ ] Milk \\[2L\\]',
        '  - Oat \\*or\\* dairy',
        '- [x] Bread',
        '  - Wholegrain',
        '  - https://example.com/bread'
      ].join('\n')
    )

    expect(await db.documents.get('entry-today')).toMatchObject({
      type: 'journal',
      title: '',
      excerpt: 'Today I restarted the v6 implementation.'
    })
    expect(await bodyOf(db, 'entry-today')).toBe(
      'Today I restarted the v6 implementation.'
    )
  })

  it('moves labels to their Space without leaving a v5 contextId', async () => {
    const { db } = await upgradeFixture()
    const focus = await db.space_labels.get('lbl-focus')

    expect(focus).toMatchObject({ spaceId: 'ctx-work', name: 'focus' })
    expect(focus && 'contextId' in focus).toBe(false)
  })

  it('does not duplicate the v5 stores into v5_backup', async () => {
    const { db } = await upgradeFixture()

    // The v5 stores are untouched by the upgrade, so they are the recovery
    // copy: a second copy inside the same atomic upgrade only doubles the
    // storage the browser must have free for the upgrade to commit.
    expect(await db.v5_backup.count()).toBe(0)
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

  it('splits Documents written before v13 into summary and body rows', async () => {
    const name = `minimind-v6-v12-${crypto.randomUUID()}`
    const v12Schema = {
      spaces: 'id, deletedAt',
      documents: 'id, spaceId, deletedAt, [spaceId+deletedAt]',
      space_labels: 'id, spaceId, deletedAt, [spaceId+deletedAt]',
      v5_backup: 'table'
    }
    const v12 = new Dexie(name) as MinimindDB
    v12.version(V5_SCHEMA_VERSION).stores(V5_SCHEMA)
    v12.version(12).stores(v12Schema)
    await v12.open()
    await v12.table('documents').put({
      id: 'legacy-doc',
      spaceId: 'space-1',
      title: 'Legacy',
      body: 'Legacy body',
      status: null,
      due: null,
      priority: false,
      position: null,
      favourite: false,
      labels: [],
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
      syncedAt: null
    })
    await v12.close()

    const upgraded = new Dexie(name) as MinimindDB
    upgraded.version(V5_SCHEMA_VERSION).stores(V5_SCHEMA)
    upgraded.version(12).stores(v12Schema)
    upgraded
      .version(V6_SCHEMA_VERSION)
      .stores(V6_SCHEMA)
      .upgrade(async (tx) => {
        await migrateV5ToV6(tx)
        await splitLegacyDocumentBodies(tx)
      })
    await upgraded.open()
    openDatabases.push(upgraded)

    expect(await upgraded.documents.get('legacy-doc')).toMatchObject({
      title: 'Legacy',
      excerpt: 'Legacy body'
    })
    expect(
      await upgraded.documents.get('legacy-doc')
    ).not.toHaveProperty('body')
    expect((await upgraded.document_bodies.get('legacy-doc'))?.body).toBe(
      'Legacy body'
    )
  })

  it('rebuilds short excerpts when the stored length grows', async () => {
    const name = `minimind-v6-v13-${crypto.randomUUID()}`
    const body = 'a'.repeat(DOCUMENT_EXCERPT_LENGTH + 50)

    const v13 = new Dexie(name) as MinimindDB
    v13.version(13).stores(V6_SCHEMA)
    await v13.open()
    await v13.documents.put({
      id: 'old-excerpt',
      spaceId: 'space-1',
      title: 'Old excerpt',
      excerpt: 'a'.repeat(280),
      status: null,
      due: null,
      priority: false,
      position: null,
      favourite: false,
      labels: [],
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
      syncedAt: null
    })
    await v13.document_bodies.put({ id: 'old-excerpt', body })
    await v13.close()

    const upgraded = new Dexie(name) as MinimindDB
    upgraded.version(13).stores(V6_SCHEMA)
    upgraded
      .version(14)
      .stores(V6_SCHEMA)
      .upgrade(refreshDocumentExcerpts)
    await upgraded.open()
    openDatabases.push(upgraded)

    const summary = await upgraded.documents.get('old-excerpt')
    expect(summary?.excerpt).toHaveLength(DOCUMENT_EXCERPT_LENGTH)
    expect(summary?.excerpt).toBe(body.slice(0, DOCUMENT_EXCERPT_LENGTH))
  })

  it('normalizes legacy three-level priorities to booleans', async () => {
    const name = `minimind-v6-v14-${crypto.randomUUID()}`
    const levels = [
      ['high', 'high'],
      ['medium', 'medium'],
      ['low', 'low'],
      ['none', null]
    ] as const

    const v14 = new Dexie(name) as MinimindDB
    v14.version(14).stores(V6_SCHEMA)
    await v14.open()
    for (const [id, priority] of levels) {
      await v14.table('documents').put({
        id,
        spaceId: 'space-1',
        type: 'task',
        title: id,
        excerpt: '',
        status: 'todo',
        due: null,
        priority,
        position: null,
        favourite: false,
        labels: [],
        createdAt: 1,
        updatedAt: 1,
        deletedAt: null,
        syncedAt: null
      })
    }
    await v14.close()

    const upgraded = new Dexie(name) as MinimindDB
    upgraded.version(14).stores(V6_SCHEMA)
    upgraded
      .version(V6_SCHEMA_VERSION)
      .stores(V6_SCHEMA)
      .upgrade(normalizeDocumentPriorities)
    await upgraded.open()
    openDatabases.push(upgraded)

    for (const [id] of levels) {
      const document = await upgraded.documents.get(id)
      expect(document?.priority).toBe(id === 'high')
    }
  })
})
