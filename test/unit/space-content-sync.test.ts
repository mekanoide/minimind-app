import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vite-plus/test'
import {
  loadSpaceContentKeys,
  pullSpaceContent,
  pushSpaceContent,
  syncSpaceContent
} from '../../app/services/space-content-sync'
import type {
  SpaceContentContext,
  SpaceContentReport,
  DocumentBodyPayload,
  DocumentMetadataPayload
} from '../../app/services/space-content-sync'
import { createDocumentDoc, encodeState, sealCrdtPayload } from '../../app/services/document-crdt'
import { getLocalDatabase } from '../../app/services/db'
import { FakeSharingSupabase } from '../helpers/fakeSharingSupabase'
import {
  exportPublicKey,
  generateSpaceDek,
  generateX25519Keypair,
  openDocumentContent,
  sealDocumentContent,
  wrapDekForRecipient
} from '../../app/utils/sharing-crypto'
import type { JournalEntry, List, Note, Task } from '../../types/content'

/** Shape of the `append_document_updates` argument, for assertions only. */
type AppendArgs = {
  p_updates: Array<{
    client_seq: number
    dek_epoch: number
    encrypted_update: string
  }>
}

function appendArgs(call: { args?: Record<string, unknown> }): AppendArgs {
  return call.args as AppendArgs
}

const db = getLocalDatabase()
const SPACE_ID = 'space-1'
const NOTE_ID = 'note-1'
const START = Date.parse('2026-11-07T10:00:00.000Z')

const base = {
  contextId: SPACE_ID,
  createdAt: START,
  updatedAt: START,
  deletedAt: null,
  syncedAt: null
}

function makeNote(overrides: Partial<Note> = {}): Note {
  return {
    id: NOTE_ID,
    ...base,
    title: 'First note',
    content: 'Body text',
    preview: 'Body text',
    favourite: false,
    labels: [],
    ...overrides
  }
}

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    ...base,
    title: 'Ship it',
    description: 'With tests',
    completed: false,
    priority: 'high',
    dueDate: START + 86_400_000,
    position: 2,
    labels: ['label-1'],
    ...overrides
  }
}

function makeList(overrides: Partial<List> = {}): List {
  return {
    id: 'list-1',
    ...base,
    title: 'Groceries',
    items: [
      { id: 'item-1', title: 'Milk', position: 0, checked: true },
      { id: 'item-2', title: 'Bread', position: 1, description: 'Sourdough' }
    ],
    preview: 'Milk, Bread',
    favourite: true,
    labels: [],
    ...overrides
  }
}

function makeEntry(overrides: Partial<JournalEntry> = {}): JournalEntry {
  return {
    id: 'entry-1',
    ...base,
    content: 'Today was long.',
    ...overrides
  }
}

async function context(): Promise<{
  ctx: SpaceContentContext
  fake: FakeSharingSupabase
  dek: CryptoKey
}> {
  const fake = new FakeSharingSupabase()
  const dek = await generateSpaceDek()
  return {
    fake,
    dek,
    ctx: {
      client: fake,
      database: db,
      spaceId: SPACE_ID,
      keyring: new Map([[1, dek]]),
      epoch: 1
    }
  }
}

/** Writes the server rows a member's device would have pushed. */
async function seedRemote(
  fake: FakeSharingSupabase,
  dek: CryptoKey,
  input: {
    id: string
    metadata: DocumentMetadataPayload
    body: DocumentBodyPayload
    updatedAt: number
    seq?: number
    epoch?: number
  }
): Promise<void> {
  const epoch = input.epoch ?? 1
  await fake.from('documents').upsert(
    {
      id: input.id,
      space_id: SPACE_ID,
      encrypted_metadata: await sealDocumentContent(
        dek,
        input.metadata,
        input.id,
        epoch
      ),
      dek_epoch: epoch,
      created_at: new Date(input.updatedAt).toISOString(),
      updated_at: new Date(input.updatedAt).toISOString(),
      deleted_at: null
    },
    { onConflict: 'id' }
  )
  await fake.from('document_updates').upsert(
    {
      document_id: input.id,
      server_seq: input.seq ?? 1,
      space_id: SPACE_ID,
      encrypted_update: await sealDocumentContent(
        dek,
        input.body,
        input.id,
        epoch
      ),
      dek_epoch: epoch,
      created_at: new Date(input.updatedAt).toISOString()
    },
    { onConflict: 'document_id' }
  )
}

beforeEach(async () => {
  await db.notes.clear()
  await db.tasks.clear()
  await db.lists.clear()
  await db.entries.clear()
  await db.preferences.clear()
})

describe('pushSpaceContent', () => {
  it('publishes a note metadata and body, then stops', async () => {
    const { ctx, fake, dek } = await context()
    fake.rpcResults.set('append_document_updates', [{ server_seq: 1 }])
    await db.notes.put(makeNote())

    expect(await pushSpaceContent(ctx)).toBe(1)

    const row = [...fake.tables.get('documents')!.values()][0]!
    expect(row).toMatchObject({ id: NOTE_ID, space_id: SPACE_ID, dek_epoch: 1 })
    const metadata = await openDocumentContent<DocumentMetadataPayload>(
      dek,
      row.encrypted_metadata as string,
      NOTE_ID,
      1
    )
    expect(metadata).toMatchObject({
      kind: 'note',
      title: 'First note',
      updatedAt: START
    })

    const append = fake.rpcCalls.find(
      (call) => call.fn === 'append_document_updates'
    )
    const updates = append ? appendArgs(append).p_updates : []
    expect(updates).toHaveLength(1)
    expect(updates[0]).toMatchObject({ dek_epoch: 1, client_seq: 1 })
    expect(
      await openDocumentContent<DocumentBodyPayload>(
        dek,
        updates[0]!.encrypted_update,
        NOTE_ID,
        1
      )
    ).toEqual({ content: 'Body text' })

    // Nothing changed since the push: a second pass is a no-op.
    expect(await pushSpaceContent(ctx)).toBe(0)
  })

  it('publishes a task with its status, due date and body', async () => {
    const { ctx, fake, dek } = await context()
    fake.rpcResults.set('append_document_updates', [{ server_seq: 1 }])
    await db.tasks.put(makeTask())

    expect(await pushSpaceContent(ctx)).toBe(1)

    const row = [...fake.tables.get('documents')!.values()][0]!
    const metadata = await openDocumentContent<DocumentMetadataPayload>(
      dek,
      row.encrypted_metadata as string,
      'task-1',
      1
    )
    expect(metadata).toMatchObject({
      kind: 'task',
      title: 'Ship it',
      completed: false,
      priority: 'high',
      dueDate: START + 86_400_000,
      position: 2,
      labels: ['label-1']
    })

    const append = fake.rpcCalls.find(
      (call) => call.fn === 'append_document_updates'
    )!
    expect(
      await openDocumentContent<DocumentBodyPayload>(
        dek,
        appendArgs(append).p_updates[0]!.encrypted_update,
        'task-1',
        1
      )
    ).toEqual({ description: 'With tests' })
  })

  it('publishes a list with its items and an entry with its content', async () => {
    const { ctx, fake } = await context()
    fake.rpcResults.set('append_document_updates', [{ server_seq: 1 }])
    await db.lists.put(makeList())
    await db.entries.put(makeEntry())

    expect(await pushSpaceContent(ctx)).toBe(2)

    const ids = [...fake.tables.get('documents')!.values()].map(
      (row) => row.id
    )
    expect(ids.sort()).toEqual(['entry-1', 'list-1'])
  })

  it('pushes an edit again with the next client sequence', async () => {
    const { ctx, fake } = await context()
    fake.rpcResults.set('append_document_updates', [{ server_seq: 1 }])
    await db.notes.put(makeNote({ updatedAt: START - 1000 }))
    await pushSpaceContent(ctx)

    await db.notes.put(
      makeNote({ content: 'Edited body', updatedAt: START + 5000 })
    )
    expect(await pushSpaceContent(ctx)).toBe(1)

    const sequences = fake.rpcCalls
      .filter((call) => call.fn === 'append_document_updates')
      .map((call) => appendArgs(call).p_updates[0]!.client_seq)
    expect(sequences).toEqual([1, 2])
  })

  it('propagates a delete through deleted_at without a body update', async () => {
    const { ctx, fake } = await context()
    await db.notes.put(
      makeNote({ deletedAt: START + 9000, updatedAt: START + 9000 })
    )

    expect(await pushSpaceContent(ctx)).toBe(1)

    const row = [...fake.tables.get('documents')!.values()][0]!
    expect(row.deleted_at).toBe(new Date(START + 9000).toISOString())
    expect(
      fake.rpcCalls.some((call) => call.fn === 'append_document_updates')
    ).toBe(false)
  })

  it('does nothing without a key for the current epoch', async () => {
    const { ctx } = await context()
    await db.notes.put(makeNote())

    expect(await pushSpaceContent({ ...ctx, keyring: new Map() })).toBe(0)
    expect(await db.preferences.get('doc_sync:note-1')).toBeUndefined()
  })
})

describe('pullSpaceContent', () => {
  it("materialises another member's note", async () => {
    const { ctx, fake, dek } = await context()
    await seedRemote(fake, dek, {
      id: 'remote-note',
      metadata: {
        kind: 'note',
        title: 'From the other account',
        favourite: false,
        labels: [],
        createdAt: START,
        updatedAt: START + 60_000
      },
      body: { content: 'Written elsewhere' },
      updatedAt: START + 60_000
    })

    expect(await pullSpaceContent(ctx)).toBe(1)

    expect(await db.notes.get('remote-note')).toMatchObject({
      id: 'remote-note',
      contextId: SPACE_ID,
      title: 'From the other account',
      content: 'Written elsewhere',
      preview: 'Written elsewhere',
      updatedAt: START + 60_000
    })

    // A pulled row is not pushed back.
    expect(await pushSpaceContent(ctx)).toBe(0)
  })

  it('routes a task document to the tasks table', async () => {
    const { ctx, fake, dek } = await context()
    await seedRemote(fake, dek, {
      id: 'remote-task',
      metadata: {
        kind: 'task',
        title: 'Remote task',
        completed: true,
        priority: 'medium',
        dueDate: START + 3600_000,
        position: 3,
        labels: ['l-1'],
        createdAt: START,
        updatedAt: START + 60_000
      },
      body: { description: 'Detail' },
      updatedAt: START + 60_000
    })

    expect(await pullSpaceContent(ctx)).toBe(1)

    expect(await db.tasks.get('remote-task')).toMatchObject({
      title: 'Remote task',
      description: 'Detail',
      completed: true,
      priority: 'medium',
      dueDate: START + 3600_000,
      position: 3,
      labels: ['l-1'],
      contextId: SPACE_ID
    })
    expect(await db.notes.get('remote-task')).toBeUndefined()
  })

  it('routes a list document with its items and an entry document', async () => {
    const { ctx, fake, dek } = await context()
    await seedRemote(fake, dek, {
      id: 'remote-list',
      metadata: {
        kind: 'list',
        title: 'Remote list',
        favourite: true,
        labels: [],
        createdAt: START,
        updatedAt: START + 60_000
      },
      body: {
        items: [{ id: 'i-1', title: 'Milk', position: 0, checked: false }],
        content: 'Milk'
      },
      updatedAt: START + 60_000
    })
    await seedRemote(fake, dek, {
      id: 'remote-entry',
      metadata: { kind: 'entry', createdAt: START, updatedAt: START + 60_000 },
      body: { content: 'A day' },
      updatedAt: START + 60_000
    })

    expect(await pullSpaceContent(ctx)).toBe(2)

    const list = await db.lists.get('remote-list')
    expect(list).toMatchObject({ title: 'Remote list', preview: 'Milk', favourite: true })
    expect(list?.items).toEqual([
      { id: 'i-1', title: 'Milk', position: 0, checked: false }
    ])
    expect(await db.entries.get('remote-entry')).toMatchObject({
      content: 'A day'
    })
  })

  it('treats a document without a kind as a note', async () => {
    const { ctx, fake, dek } = await context()
    await seedRemote(fake, dek, {
      id: 'legacy-note',
      metadata: { title: 'Older push', createdAt: START, updatedAt: START + 1000 },
      body: { content: 'Body' },
      updatedAt: START + 1000
    })

    expect(await pullSpaceContent(ctx)).toBe(1)
    expect(await db.notes.get('legacy-note')).toMatchObject({ content: 'Body' })
  })

  it('keeps the newer local edit and ignores an older remote', async () => {
    const { ctx, fake, dek } = await context()
    await seedRemote(fake, dek, {
      id: NOTE_ID,
      metadata: {
        kind: 'note',
        title: 'Remote title',
        favourite: false,
        labels: [],
        createdAt: START,
        updatedAt: START
      },
      body: { content: 'Remote body' },
      updatedAt: START
    })
    await db.notes.put(
      makeNote({ content: 'Local newer', updatedAt: START + 30_000 })
    )

    expect(await pullSpaceContent(ctx)).toBe(0)
    expect((await db.notes.get(NOTE_ID))?.content).toBe('Local newer')
  })

  it('applies a remote delete', async () => {
    const { ctx, fake, dek } = await context()
    await db.notes.put(makeNote())
    await seedRemote(fake, dek, {
      id: NOTE_ID,
      metadata: {
        kind: 'note',
        title: 'First note',
        favourite: false,
        labels: [],
        createdAt: START,
        updatedAt: START + 10_000
      },
      body: { content: 'Body text' },
      updatedAt: START + 10_000
    })
    // Mark the row deleted on the server, as the other member's delete does.
    const rows = fake.tables.get('documents')!
    rows.set(NOTE_ID, {
      ...rows.get(NOTE_ID)!,
      deleted_at: new Date(START + 10_000).toISOString()
    })

    expect(await pullSpaceContent(ctx)).toBe(1)
    expect((await db.notes.get(NOTE_ID))?.deletedAt).toBe(START + 10_000)
  })

  it('skips a document sealed with an epoch this device cannot open', async () => {
    const { ctx, fake, dek } = await context()
    await seedRemote(fake, dek, {
      id: 'rotated-note',
      metadata: { title: 'Sealed', createdAt: START, updatedAt: START + 1000 },
      body: { content: 'Body' },
      updatedAt: START + 1000,
      epoch: 2
    })

    const report: SpaceContentReport = { unreadable: new Set() }

    expect(await pullSpaceContent(ctx, report)).toBe(0)
    expect(await db.notes.get('rotated-note')).toBeUndefined()
    expect([...report.unreadable]).toEqual(['rotated-note'])
  })

  it('reports a document whose body update is sealed with a missing epoch', async () => {
    const { ctx, fake, dek } = await context()
    const metadata: DocumentMetadataPayload = {
      kind: 'note',
      title: 'Rotated body',
      favourite: false,
      labels: [],
      createdAt: START,
      updatedAt: START + 1000
    }
    await fake.from('documents').upsert(
      {
        id: 'rotated-body',
        space_id: SPACE_ID,
        encrypted_metadata: await sealDocumentContent(
          dek,
          metadata,
          'rotated-body',
          1
        ),
        dek_epoch: 1,
        created_at: new Date(START).toISOString(),
        updated_at: new Date(START + 1000).toISOString(),
        deleted_at: null
      },
      { onConflict: 'id' }
    )
    await fake.from('document_updates').upsert(
      {
        document_id: 'rotated-body',
        server_seq: 1,
        space_id: SPACE_ID,
        encrypted_update: await sealDocumentContent(
          dek,
          { content: 'Hidden' },
          'rotated-body',
          2
        ),
        dek_epoch: 2,
        created_at: new Date(START + 1000).toISOString()
      },
      { onConflict: 'document_id' }
    )

    const report: SpaceContentReport = { unreadable: new Set() }

    expect(await pullSpaceContent(ctx, report)).toBe(0)
    expect([...report.unreadable]).toEqual(['rotated-body'])
  })

  it('materialises a note from the projection a snapshot carries', async () => {
    const { ctx, fake, dek } = await context()
    const doc = createDocumentDoc()
    doc.getText('body').insert(0, 'snapshot body')
    const updatedAt = START + 2000

    await fake.from('documents').upsert(
      {
        id: 'compacted-note',
        space_id: SPACE_ID,
        encrypted_metadata: await sealDocumentContent(
          dek,
          {
            kind: 'note',
            title: 'Compacted',
            favourite: false,
            labels: [],
            createdAt: START,
            updatedAt
          },
          'compacted-note',
          1
        ),
        dek_epoch: 1,
        created_at: new Date(START).toISOString(),
        updated_at: new Date(updatedAt).toISOString(),
        deleted_at: null
      },
      { onConflict: 'id' }
    )
    // Compaction deleted every update it covered: only the snapshot is left.
    await fake.from('document_snapshots').upsert(
      {
        document_id: 'compacted-note',
        space_id: SPACE_ID,
        encrypted_snapshot: await sealCrdtPayload(
          dek,
          encodeState(doc, { content: 'snapshot body' }),
          'compacted-note',
          1
        ),
        sequence: 5,
        dek_epoch: 1,
        updated_at: new Date(updatedAt).toISOString()
      },
      { onConflict: 'document_id' }
    )

    expect(await pullSpaceContent(ctx)).toBe(1)
    expect(await db.notes.get('compacted-note')).toMatchObject({
      content: 'snapshot body',
      preview: 'snapshot body'
    })
  })

  it('prefers a projection written after the snapshot over the sealed one', async () => {
    const { ctx, fake, dek } = await context()
    const doc = createDocumentDoc()
    doc.getText('body').insert(0, 'old')
    const updatedAt = START + 4000

    await fake.from('documents').upsert(
      {
        id: 'edited-note',
        space_id: SPACE_ID,
        encrypted_metadata: await sealDocumentContent(
          dek,
          {
            kind: 'note',
            title: 'Edited after compaction',
            favourite: false,
            labels: [],
            createdAt: START,
            updatedAt
          },
          'edited-note',
          1
        ),
        dek_epoch: 1,
        created_at: new Date(START).toISOString(),
        updated_at: new Date(updatedAt).toISOString(),
        deleted_at: null
      },
      { onConflict: 'id' }
    )
    await fake.from('document_snapshots').upsert(
      {
        document_id: 'edited-note',
        space_id: SPACE_ID,
        encrypted_snapshot: await sealCrdtPayload(
          dek,
          encodeState(doc, { content: 'old' }),
          'edited-note',
          1
        ),
        sequence: 5,
        dek_epoch: 1,
        updated_at: new Date(START + 2000).toISOString()
      },
      { onConflict: 'document_id' }
    )
    await fake.from('document_updates').upsert(
      {
        document_id: 'edited-note',
        server_seq: 6,
        space_id: SPACE_ID,
        encrypted_update: await sealDocumentContent(
          dek,
          { content: 'new' },
          'edited-note',
          1
        ),
        dek_epoch: 1,
        created_at: new Date(START + 3000).toISOString()
      },
      { onConflict: 'document_id' }
    )

    expect(await pullSpaceContent(ctx)).toBe(1)
    expect(await db.notes.get('edited-note')).toMatchObject({ content: 'new' })
  })
})

describe('syncSpaceContent', () => {
  it('does not republish a stale copy: the newer remote wins the pass', async () => {
    const { ctx, fake, dek } = await context()
    // An offline device: an old local copy and no sync marker yet, so every
    // row looks pending. Pushing first would make this body the newest one.
    await db.notes.put(makeNote({ content: 'Stale local', updatedAt: START }))
    await seedRemote(fake, dek, {
      id: NOTE_ID,
      metadata: {
        kind: 'note',
        title: 'First note',
        favourite: false,
        labels: [],
        createdAt: START,
        updatedAt: START + 60_000
      },
      body: { content: 'Newer remote' },
      updatedAt: START + 60_000
    })

    expect(await syncSpaceContent(ctx)).toEqual({
      pushed: 0,
      applied: 1,
      unreadable: 0
    })

    expect((await db.notes.get(NOTE_ID))?.content).toBe('Newer remote')
    expect(
      fake.rpcCalls.some((call) => call.fn === 'append_document_updates')
    ).toBe(false)
    expect(fake.tables.get('documents')!.get(NOTE_ID)?.updated_at).toBe(
      new Date(START + 60_000).toISOString()
    )
  })

  it('pushes local changes and then applies the remote ones', async () => {
    const { ctx, fake, dek } = await context()
    fake.rpcResults.set('append_document_updates', [{ server_seq: 2 }])
    await db.notes.put(makeNote())
    await db.tasks.put(makeTask({ updatedAt: START - 5000 }))
    await seedRemote(fake, dek, {
      id: 'remote-note',
      metadata: { title: 'Remote', createdAt: START, updatedAt: START + 1000 },
      body: { content: 'From elsewhere' },
      updatedAt: START + 1000
    })

    expect(await syncSpaceContent(ctx)).toEqual({
      pushed: 2,
      applied: 1,
      unreadable: 0
    })
    expect(await db.notes.get(NOTE_ID)).toBeTruthy()
    expect(await db.notes.get('remote-note')).toBeTruthy()
  })
})

describe('loadSpaceContentKeys', () => {
  it("reads the Space's current epoch and the keyring for every epoch held", async () => {
    const fake = new FakeSharingSupabase()
    const recipient = await generateX25519Keypair()
    const publicKey = await exportPublicKey(recipient.publicKey)
    const epochOne = await generateSpaceDek()
    const epochTwo = await generateSpaceDek()

    await fake.from('spaces').upsert(
      { id: SPACE_ID, dek_epoch: 2 },
      { onConflict: 'id' }
    )
    for (const [epoch, dek] of [
      [1, epochOne],
      [2, epochTwo]
    ] as const) {
      await fake.from('membership_keys').upsert(
        {
          space_id: SPACE_ID,
          user_id: 'user-1',
          dek_epoch: epoch,
          wrapped_dek: await wrapDekForRecipient(dek, publicKey),
          algorithm: 'ECDH-HKDF-AES-KW'
        },
        { onConflict: 'dek_epoch' }
      )
    }

    const keys = await loadSpaceContentKeys(fake, SPACE_ID, recipient.privateKey)
    expect(keys.epoch).toBe(2)
    expect([...keys.keyring.keys()].sort()).toEqual([1, 2])
  })
})
