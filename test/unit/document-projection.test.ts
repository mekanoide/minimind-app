import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it } from 'vite-plus/test'
import type { MinimindDB } from '../../types/database'
import type { Document } from '../../types/v6'
import {
  backfillDocuments,
  DOCUMENTS_MIRROR_VERSION
} from '../../app/services/document-projection'
import { V6_SCHEMA, V6_SCHEMA_VERSION } from '../../app/utils/v6-upgrade'
import { getDocument, putDocument } from '../../app/services/document-records'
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

describe('documents backfill', () => {
  it('backfills v5 rows with their Space, title, body, favourite and labels', async () => {
    const database = await createProjectionDatabase()
    await database.contexts.add(context)
    await database.notes.add(note)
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

    expect(await backfillDocuments(database)).toBe(2)
    expect(await database.documents.get(note.id)).toMatchObject({
      id: note.id,
      spaceId: context.id,
      type: 'document',
      title: 'A note',
      excerpt: 'Body text',
      favourite: true,
      labels: ['label-1'],
      sourceTable: 'notes'
    })
    expect((await getDocument(database, note.id))?.body).toBe('Body text')
    expect(await database.documents.get('task-1')).toMatchObject({
      type: 'task',
      excerpt: 'Details',
      status: 'done',
      due: 1_700_000_000_000,
      priority: 'high',
      position: 4,
      sourceTable: 'tasks'
    })
  })

  it('never overwrites an existing Document and skips once its marker is current', async () => {
    const database = await createProjectionDatabase()
    await database.contexts.add(context)
    await database.notes.add(note)
    await putDocument(database, {
      id: note.id,
      spaceId: context.id,
      type: 'document',
      sourceTable: 'notes',
      title: 'A note',
      body: 'Edited through the store',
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
    } as Document & { sourceTable: 'notes' })

    expect(await backfillDocuments(database)).toBe(0)
    expect((await getDocument(database, note.id))?.body).toBe(
      'Edited through the store'
    )

    await database.documents.clear()
    await database.preferences.put({
      key: 'v6_documents_backfill_version',
      value: String(DOCUMENTS_MIRROR_VERSION)
    })
    expect(await backfillDocuments(database)).toBe(0)
    expect(await database.documents.count()).toBe(0)
  })
})
