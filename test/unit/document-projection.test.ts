import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import type { MinimindDB } from '../../types/database'
import type { Document } from '../../types/v6'
import {
  backfillDocuments,
  DOCUMENTS_MIRROR_VERSION,
  ensureDocumentsMirror,
  installDocumentProjectionHooks,
  rebuildDocuments,
  toDocument
} from '../../app/services/document-projection'
import { V6_SCHEMA, V6_SCHEMA_VERSION } from '../../app/utils/v6-upgrade'
import {
  getDocument,
  putDocument
} from '../../app/services/document-records'
import { V5_SCHEMA, V5_SCHEMA_VERSION } from '../fixtures/v5-database'

const openDatabases: MinimindDB[] = []

afterEach(async () => {
  for (const database of openDatabases.splice(0)) {
    database.close()
    await Dexie.delete(database.name)
  }
})

async function createProjectionDatabase(): Promise<MinimindDB> {
  const name = `minimind-projection-${crypto.randomUUID()}`
  const database = new Dexie(name) as MinimindDB
  database.version(V5_SCHEMA_VERSION).stores(V5_SCHEMA)
  database.version(V6_SCHEMA_VERSION).stores(V6_SCHEMA)
  installDocumentProjectionHooks(database)
  await database.open()
  openDatabases.push(database)
  return database
}

const context = {
  id: 'ctx-life',
  name: 'Life',
  color: 'blue',
  position: 0,
  createdAt: 1,
  updatedAt: 1,
  deletedAt: null,
  syncedAt: null
}

const note = {
  id: 'note-1',
  contextId: context.id,
  title: 'A note',
  content: 'Body text',
  preview: 'Body text',
  favourite: true,
  labels: ['label-1'],
  createdAt: 2,
  updatedAt: 2,
  deletedAt: null,
  syncedAt: null
}

async function seedContext(database: MinimindDB): Promise<void> {
  await database.contexts.add(context)
}

/** The projection runs after the write transaction commits. */
async function waitForDocument(
  database: MinimindDB,
  id: string,
  predicate: (document: Record<string, unknown> | undefined) => boolean
): Promise<void> {
  await vi.waitFor(async () => {
    expect(predicate(await database.documents.get(id))).toBe(true)
  })
}

describe('documents projection (ticket 08, phase 0)', () => {
  it('projects a new note with its Space, title, body, favourite and labels', async () => {
    const database = await createProjectionDatabase()
    await seedContext(database)

    await database.notes.add(note)

    await waitForDocument(database, note.id, (document) => document?.title === 'A note')
    expect(await database.documents.get(note.id)).toMatchObject({
      id: note.id,
      spaceId: context.id,
      type: 'document',
      title: 'A note',
      excerpt: 'Body text',
      favourite: true,
      labels: ['label-1'],
      status: null,
      due: null,
      priority: null,
      sourceTable: 'notes'
    })
    expect((await database.documents.get(note.id)) as unknown as { body?: string })
      .not.toHaveProperty('body')
    expect((await getDocument(database, note.id))?.body).toBe('Body text')
  })

  it('updates the Document on edit and on soft delete, and removes it on hard delete', async () => {
    const database = await createProjectionDatabase()
    await seedContext(database)
    await database.notes.add(note)
    await waitForDocument(database, note.id, (document) => document?.title === 'A note')

    await database.notes.update(note.id, { title: 'Edited', content: 'New body' })
    await waitForDocument(database, note.id, (document) => document?.title === 'Edited')
    expect(await database.documents.get(note.id)).toMatchObject({
      title: 'Edited',
      excerpt: 'New body'
    })
    expect((await getDocument(database, note.id))?.body).toBe('New body')

    const deletedAt = Date.now()
    await database.notes.update(note.id, { deletedAt })
    await waitForDocument(database, note.id, (document) => document?.deletedAt === deletedAt)

    await database.notes.delete(note.id)
    await vi.waitFor(async () => {
      expect(await database.documents.get(note.id)).toBeUndefined()
    })
  })

  it('maps a task to status, due, priority and position', async () => {
    const database = await createProjectionDatabase()
    await seedContext(database)

    await database.tasks.add({
      id: 'task-1',
      contextId: context.id,
      title: 'Ship it',
      description: 'Details',
      priority: 'high',
      completed: true,
      dueDate: 1_700_000_000_000,
      position: 4,
      labels: ['label-1'],
      createdAt: 3,
      updatedAt: 3,
      deletedAt: null,
      syncedAt: null
    })

    await waitForDocument(database, 'task-1', (document) => document?.title === 'Ship it')
    expect(await database.documents.get('task-1')).toMatchObject({
      type: 'task',
      excerpt: 'Details',
      status: 'done',
      due: 1_700_000_000_000,
      priority: 'high',
      position: 4,
      sourceTable: 'tasks'
    })
    expect((await getDocument(database, 'task-1'))?.body).toBe('Details')
  })

  it('serialises a list as an escaped Markdown checklist', async () => {
    const database = await createProjectionDatabase()
    await seedContext(database)

    await database.lists.add({
      id: 'list-1',
      contextId: context.id,
      title: 'Shopping',
      items: [
        { id: 'i1', title: 'Milk', checked: true, position: 0 },
        { id: 'i2', title: 'A *star*', description: 'note', position: 1 }
      ],
      preview: '',
      favourite: false,
      labels: [],
      createdAt: 4,
      updatedAt: 4,
      deletedAt: null,
      syncedAt: null
    })

    await waitForDocument(database, 'list-1', (document) => document?.title === 'Shopping')
    expect(await database.documents.get('list-1')).toMatchObject({
      type: 'document',
      excerpt: '- [x] Milk\n- [ ] A \\*star\\*\n  - note'
    })
    expect((await getDocument(database, 'list-1'))?.body).toBe(
      '- [x] Milk\n- [ ] A \\*star\\*\n  - note'
    )
  })

  it('rebuilds every v5 row, drops projected orphans and keeps captured Documents', async () => {
    const database = await createProjectionDatabase()
    await seedContext(database)
    await database.notes.add(note)
    await database.entries.add({
      id: 'entry-1',
      contextId: context.id,
      content: 'Journal body',
      createdAt: 5,
      updatedAt: 5,
      deletedAt: null,
      syncedAt: null
    })
    // A Document whose v5 row was hard-deleted: still a projection, so it goes.
    await putDocument(database, {
      id: 'orphan-local',
      spaceId: context.id,
      type: 'document',
      sourceTable: 'notes',
      title: '',
      body: '',
      status: null,
      due: null,
      priority: null,
      position: null,
      favourite: false,
      labels: [],
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
      syncedAt: null
    } as Document & { sourceTable: 'notes' })
    // Created after the cutover: no v5 row and no sourceTable, so it stays.
    await putDocument(database, {
      id: 'captured-local',
      spaceId: context.id,
      type: 'document',
      title: 'Comprar pan',
      body: 'Comprar pan',
      status: null,
      due: null,
      priority: null,
      position: null,
      favourite: false,
      labels: [],
      createdAt: 2,
      updatedAt: 2,
      deletedAt: null,
      syncedAt: null
    })
    await putDocument(database, {
      id: 'server-only',
      spaceId: 'space-not-on-this-device',
      type: 'document',
      title: '',
      body: '',
      status: null,
      due: null,
      priority: null,
      position: null,
      favourite: false,
      labels: [],
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
      syncedAt: null
    })

    const projected = await rebuildDocuments(database)

    expect(projected).toBe(2)
    expect(await database.documents.get(note.id)).toBeDefined()
    expect(await database.documents.get('entry-1')).toBeDefined()
    expect(await database.documents.get('orphan-local')).toBeUndefined()
    expect(await database.documents.get('captured-local')).toBeDefined()
    expect(await database.documents.get('server-only')).toBeDefined()
  })

  it('skips the rebuild when the mirror marker is current', async () => {
    const database = await createProjectionDatabase()
    await database.preferences.put({
      key: 'v6_documents_mirror_version',
      value: String(DOCUMENTS_MIRROR_VERSION)
    })

    expect(await ensureDocumentsMirror(database)).toBe(0)
  })

  it('backfills only the missing Documents and never overwrites an edited one', async () => {
    const database = await createProjectionDatabase()
    await seedContext(database)
    await database.notes.add(note)
    await database.entries.add({
      id: 'entry-1',
      contextId: context.id,
      content: 'Journal body',
      createdAt: 3,
      updatedAt: 3,
      deletedAt: null,
      syncedAt: null
    })
    await waitForDocument(database, 'entry-1', (document) => document !== undefined)

    // Simulate a build that never projected, then edit one Document through
    // the Documents store.
    await database.documents.clear()
    await database.document_bodies.clear()
    await putDocument(database, {
      ...toDocument('notes', note),
      sourceTable: 'notes',
      body: 'Edited through the store'
    } as Document & { sourceTable: 'notes' })

    expect(await backfillDocuments(database)).toBe(1)
    expect(await database.documents.get(note.id)).toMatchObject({
      excerpt: 'Edited through the store'
    })
    expect((await getDocument(database, note.id))?.body).toBe(
      'Edited through the store'
    )
    expect(await database.documents.get('entry-1')).toBeDefined()
  })

  it('skips the backfill once its marker is current', async () => {
    const database = await createProjectionDatabase()
    await seedContext(database)
    await database.notes.add(note)
    await waitForDocument(database, note.id, (document) => document !== undefined)
    await database.documents.clear()
    await database.preferences.put({
      key: 'v6_documents_backfill_version',
      value: String(DOCUMENTS_MIRROR_VERSION)
    })

    expect(await backfillDocuments(database)).toBe(0)
    expect(await database.documents.count()).toBe(0)
  })
})
