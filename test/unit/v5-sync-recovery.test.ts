import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vite-plus/test'
import { getLocalDatabase } from '../../app/services/db'
import { getDocument, putDocument } from '../../app/services/document-records'
import {
  recoverV5SyncedContent,
  V5_RECOVERY_MARKER
} from '../../app/services/v5-sync-recovery'
import type { Document } from '../../types/v6'
import { FakeSharingSupabase } from '../helpers/fakeSharingSupabase'

const db = getLocalDatabase()
const SPACE_ID = 'ctx-1'
const START = '2026-11-01T10:00:00.000Z'

const decrypt = async (sealed: string): Promise<Record<string, unknown>> =>
  JSON.parse(sealed) as Record<string, unknown>

function row(
  id: string,
  secrets: Record<string, unknown>,
  extra: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    id,
    context_id: SPACE_ID,
    created_at: START,
    updated_at: START,
    encrypted_data: JSON.stringify(secrets),
    ...extra
  }
}

function remote(): FakeSharingSupabase {
  const fake = new FakeSharingSupabase()
  fake.tables.set(
    'contexts',
    new Map([
      [
        SPACE_ID,
        row(SPACE_ID, { name: 'Life' }, { color: 'blue', position: 0 })
      ]
    ])
  )
  fake.tables.set('notes', new Map([['note-1', row('note-1', { title: 'Note', content: 'Body', preview: 'Body' })]]))
  fake.tables.set(
    'tasks',
    new Map([
      [
        'task-1',
        row('task-1', { title: 'Task', description: 'Do it' }, {
          completed: true,
          priority: 'high',
          position: 2
        })
      ]
    ])
  )
  fake.tables.set(
    'lists',
    new Map([
      [
        'list-1',
        row('list-1', {
          title: 'Groceries',
          items: [
            { id: 'i1', title: 'Milk', checked: true, position: 0 },
            { id: 'i2', title: 'Bread *toast*', position: 1 }
          ]
        })
      ]
    ])
  )
  fake.tables.set('entries', new Map([['entry-1', row('entry-1', { content: 'Dear diary' })]]))
  fake.tables.set('labels', new Map([['label-1', row('label-1', { name: 'home' })]]))
  return fake
}

beforeEach(async () => {
  await db.spaces.clear()
  await db.documents.clear()
  await db.document_bodies.clear()
  await db.space_labels.clear()
  await db.preferences.clear()
})

describe('recoverV5SyncedContent', () => {
  it('merges the v5 server rows into Spaces, Documents and Labels', async () => {
    const fake = remote()

    const result = await recoverV5SyncedContent({
      client: fake,
      database: db,
      decrypt
    })

    expect(result).toEqual({
      ran: true,
      spaces: 1,
      documents: 4,
      labels: 1,
      skipped: 0
    })

    const space = await db.spaces.get(SPACE_ID)
    expect(space).toMatchObject({
      id: SPACE_ID,
      name: 'Life',
      color: 'blue',
      isDefault: true
    })

    const task = await db.documents.get('task-1')
    expect(task).toMatchObject({
      title: 'Task',
      excerpt: 'Do it',
      status: 'done',
      priority: 'high',
      position: 2
    })
    expect((await getDocument(db, 'task-1'))?.body).toBe('Do it')

    expect((await getDocument(db, 'list-1'))?.body).toBe(
      '- [x] Milk\n- [ ] Bread \\*toast\\*'
    )

    expect(await db.documents.get('entry-1')).toMatchObject({
      type: 'journal',
      title: '',
      excerpt: 'Dear diary'
    })
    expect((await getDocument(db, 'entry-1'))?.body).toBe('Dear diary')
    expect(await db.space_labels.get('label-1')).toMatchObject({
      id: 'label-1',
      spaceId: SPACE_ID,
      name: 'home'
    })
    expect(await db.preferences.get(V5_RECOVERY_MARKER)).toBeTruthy()
  })

  it('keeps the local copy and skips a second pass', async () => {
    const fake = remote()
    const local: Document = {
      id: 'note-1',
      spaceId: SPACE_ID,
      type: 'document',
      title: 'Edited locally',
      body: 'Newer body',
      status: null,
      due: null,
      priority: null,
      position: null,
      favourite: false,
      labels: [],
      createdAt: Date.parse(START),
      updatedAt: Date.parse(START) + 1,
      deletedAt: null,
      syncedAt: null
    }
    await putDocument(db, local)

    await recoverV5SyncedContent({ client: fake, database: db, decrypt })
    expect(await db.documents.get('note-1')).toMatchObject({
      title: 'Edited locally',
      excerpt: 'Newer body'
    })
    expect((await getDocument(db, 'note-1'))?.body).toBe('Newer body')

    const again = await recoverV5SyncedContent({
      client: fake,
      database: db,
      decrypt
    })
    expect(again).toEqual({
      ran: false,
      spaces: 0,
      documents: 0,
      labels: 0,
      skipped: 0
    })
  })

  it('does not create a Document whose Space the server did not return', async () => {
    const fake = remote()
    fake.tables.set(
      'notes',
      new Map([
        [
          'orphan-1',
          row('orphan-1', { title: 'Orphan', content: '' }, {
            context_id: 'missing-space'
          })
        ]
      ])
    )

    const result = await recoverV5SyncedContent({
      client: fake,
      database: db,
      decrypt
    })

    expect(result.skipped).toBe(1)
    expect(await db.documents.get('orphan-1')).toBeUndefined()
  })
})
