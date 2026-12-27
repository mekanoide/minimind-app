import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vite-plus/test'
import {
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
import * as Y from 'yjs'
import {
  createDocumentDoc,
  encodeState,
  encodeUpdate,
  registerOpenDocument,
  sealCrdtPayload,
  unregisterOpenDocument
} from '../../app/services/document-crdt'
import { getLocalDatabase } from '../../app/services/db'
import { getDocument, putDocument } from '../../app/services/document-records'
import { FakeSharingSupabase } from '../helpers/fakeSharingSupabase'
import {
  generateSpaceDek,
  openDocumentContent,
  sealDocumentContent
} from '../../app/utils/sharing-crypto'
import type { Document } from '../../types/v6'

const db = getLocalDatabase()
const SPACE_ID = 'space-1'
const DOC_ID = 'doc-1'
const START = Date.parse('2026-11-07T10:00:00.000Z')

function makeDocument(overrides: Partial<Document> = {}): Document {
  return {
    id: DOC_ID,
    spaceId: SPACE_ID,
    type: 'document',
    title: 'First document',
    body: 'Body text',
    status: null,
    due: null,
    priority: false,
    position: null,
    favourite: false,
    labels: [],
    createdAt: START,
    updatedAt: START,
    deletedAt: null,
    syncedAt: null,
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
    deletedAt?: number | null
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
      deleted_at:
        input.deletedAt === undefined || input.deletedAt === null
          ? null
          : new Date(input.deletedAt).toISOString()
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
  await db.documents.clear()
  await db.document_bodies.clear()
  await db.preferences.clear()
})

describe('pushSpaceContent', () => {
  it('publishes the metadata and body of a Document, then stops', async () => {
    const { ctx, fake, dek } = await context()
    await putDocument(db, 
      makeDocument({ title: 'Groceries', body: '- [ ] Milk', labels: ['home'] })
    )

    expect(await pushSpaceContent(ctx)).toBe(1)

    const row = [...fake.tables.get('documents')!.values()][0]!
    expect(row).toMatchObject({ id: DOC_ID, space_id: SPACE_ID, dek_epoch: 1 })
    const metadata = await openDocumentContent<DocumentMetadataPayload>(
      dek,
      row.encrypted_metadata as string,
      DOC_ID,
      1
    )
    expect(metadata).toMatchObject({
      type: 'document',
      title: 'Groceries',
      labels: ['home'],
      status: null,
      createdAt: START
    })

    const append = fake.rpcCalls.find(
      (call) => call.fn === 'append_document_updates'
    )
    if (!append) throw new Error('append_document_updates was not called')
    const sealedBody = (
      append.args as { p_updates: Array<{ encrypted_update: string }> }
    ).p_updates[0]!.encrypted_update
    const body = await openDocumentContent<DocumentBodyPayload>(
      dek,
      sealedBody,
      DOC_ID,
      1
    )
    expect(body).toEqual({ content: '- [ ] Milk' })

    expect(await pushSpaceContent(ctx)).toBe(0)
  })

  it('publishes a soft delete without a body update', async () => {
    const { ctx, fake } = await context()
    await putDocument(db, 
      makeDocument({ deletedAt: START + 9000, updatedAt: START + 9000 })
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
    await putDocument(db, makeDocument())

    expect(await pushSpaceContent({ ...ctx, keyring: new Map() })).toBe(0)
  })

  it('skips the body projection when only metadata changes', async () => {
    const { ctx, fake, dek } = await context()
    await putDocument(db, makeDocument({ title: 'First', body: 'Body' }))
    expect(await pushSpaceContent(ctx)).toBe(1)
    const appendCalls = () =>
      fake.rpcCalls.filter((call) => call.fn === 'append_document_updates')
    expect(appendCalls()).toHaveLength(1)

    await putDocument(db, makeDocument({ title: 'Renamed', body: 'Body', updatedAt: START + 1000 }))
    expect(await pushSpaceContent(ctx)).toBe(1)
    expect(appendCalls()).toHaveLength(1)

    const row = [...fake.tables.get('documents')!.values()][0]!
    const metadata = await openDocumentContent<DocumentMetadataPayload>(
      dek,
      row.encrypted_metadata as string,
      DOC_ID,
      1
    )
    expect(metadata.title).toBe('Renamed')

    await putDocument(db, makeDocument({ title: 'Renamed', body: 'New body', updatedAt: START + 2000 }))
    expect(await pushSpaceContent(ctx)).toBe(1)
    expect(appendCalls()).toHaveLength(2)
    const appended = appendCalls()[1]!.args as {
      p_updates: Array<{ encrypted_update: string }>
    }
    expect(
      await openDocumentContent<DocumentBodyPayload>(
        dek,
        appended.p_updates[0]!.encrypted_update,
        DOC_ID,
        1
      )
    ).toEqual({ content: 'New body' })
  })

  it('upserts pending Document metadata in one request', async () => {
    const { ctx, fake } = await context()
    await putDocument(db, makeDocument({ id: 'doc-a' }))
    await putDocument(db, makeDocument({ id: 'doc-b' }))

    expect(await pushSpaceContent(ctx)).toBe(2)
    expect(fake.upsertCalls.filter((call) => call.table === 'documents')).toEqual([
      { table: 'documents', rows: 2 }
    ])
  })
})

describe('pullSpaceContent', () => {
  it('materialises a remote Document with its body and labels', async () => {
    const { ctx, fake, dek } = await context()
    await seedRemote(fake, dek, {
      id: 'remote-doc',
      metadata: {
        title: 'Remote',
        labels: ['work'],
        favourite: true,
        createdAt: START,
        updatedAt: START + 1000
      },
      body: { content: 'Remote body' },
      updatedAt: START + 1000
    })

    expect(await pullSpaceContent(ctx)).toBe(1)
    expect(await db.documents.get('remote-doc')).toMatchObject({
      spaceId: SPACE_ID,
      type: 'document',
      title: 'Remote',
      excerpt: 'Remote body',
      labels: ['work'],
      favourite: true,
      status: null
    })
    expect((await getDocument(db, 'remote-doc'))?.body).toBe('Remote body')
  })

  it('applies the legacy task fields and rebuilds a legacy checklist body', async () => {
    const { ctx, fake, dek } = await context()
    await seedRemote(fake, dek, {
      id: 'legacy-task',
      metadata: {
        kind: 'task',
        title: 'Ship it',
        completed: true,
        dueDate: START + 86_400_000,
        priority: 'high',
        position: 2,
        createdAt: START,
        updatedAt: START + 1000
      },
      body: { description: 'With tests' },
      updatedAt: START + 1000
    })
    await seedRemote(fake, dek, {
      id: 'legacy-list',
      metadata: {
        kind: 'list',
        title: 'Groceries',
        createdAt: START,
        updatedAt: START + 1000
      },
      body: {
        items: [
          { title: 'Milk', position: 0, checked: true },
          { title: 'Bread', position: 1, description: 'Sourdough' }
        ]
      },
      updatedAt: START + 1000,
      seq: 2
    })

    expect(await pullSpaceContent(ctx)).toBe(2)
    expect(await db.documents.get('legacy-task')).toMatchObject({
      type: 'task',
      status: 'done',
      due: START + 86_400_000,
      priority: true,
      position: 2,
      excerpt: 'With tests'
    })
    expect((await getDocument(db, 'legacy-task'))?.body).toBe('With tests')
    expect(await db.documents.get('legacy-list')).toMatchObject({
      type: 'document'
    })
    expect((await getDocument(db, 'legacy-list'))?.body).toBe(
      '- [x] Milk\n- [ ] Bread\n  Sourdough'
    )
  })

  it('keeps a newer local edit and ignores an older remote', async () => {
    const { ctx, fake, dek } = await context()
    await putDocument(db, 
      makeDocument({ body: 'Local newer', updatedAt: START + 30_000 })
    )
    await seedRemote(fake, dek, {
      id: DOC_ID,
      metadata: { title: 'First', createdAt: START, updatedAt: START },
      body: { content: 'Remote older' },
      updatedAt: START
    })

    expect(await pullSpaceContent(ctx)).toBe(0)
    expect((await getDocument(db, DOC_ID))?.body).toBe('Local newer')
  })

  it('reads only headers and fetches no ciphertext on an unchanged pass', async () => {
    const { ctx, fake, dek } = await context()
    await seedRemote(fake, dek, {
      id: 'remote-doc',
      metadata: { title: 'Remote', createdAt: START, updatedAt: START + 1000 },
      body: { content: 'Remote body' },
      updatedAt: START + 1000
    })
    expect(await pullSpaceContent(ctx)).toBe(1)

    fake.selectCalls.length = 0
    fake.queryLog.length = 0
    expect(await pullSpaceContent(ctx)).toBe(0)

    expect(
      fake.selectCalls.some((call) => call.columns?.includes('encrypted_'))
    ).toBe(false)
    expect(fake.queryLog.every((query) => query.range !== undefined)).toBe(true)
  })

  it('skips metadata ciphertext when the local copy wins the LWW rule', async () => {
    const { ctx, fake, dek } = await context()
    await putDocument(db, 
      makeDocument({ body: 'Local newer', updatedAt: START + 30_000 })
    )
    await seedRemote(fake, dek, {
      id: DOC_ID,
      metadata: { title: 'First', createdAt: START, updatedAt: START },
      body: { content: 'Remote older' },
      updatedAt: START
    })
    fake.selectCalls.length = 0

    expect(await pullSpaceContent(ctx)).toBe(0)
    expect(
      fake.selectCalls.some((call) => call.columns?.includes('encrypted_'))
    ).toBe(false)

    const marker = await db.preferences.get(`doc_sync:${DOC_ID}`)
    expect(JSON.parse(marker!.value)).toMatchObject({
      pushedAt: 0,
      appliedSeq: 1
    })
  })

  it('feeds remote CRDT updates into an open editor even when the local row wins LWW', async () => {
    const { ctx, fake, dek } = await context()
    await putDocument(db, 
      makeDocument({ body: 'Local newer', updatedAt: START + 30_000 })
    )
    await fake.from('documents').upsert(
      {
        id: DOC_ID,
        space_id: SPACE_ID,
        encrypted_metadata: await sealDocumentContent(
          dek,
          { title: 'Remote older', createdAt: START, updatedAt: START },
          DOC_ID,
          1
        ),
        dek_epoch: 1,
        created_at: new Date(START).toISOString(),
        updated_at: new Date(START).toISOString(),
        deleted_at: null
      },
      { onConflict: 'id' }
    )
    const remoteDoc = createDocumentDoc()
    remoteDoc.getText('body').insert(0, 'from elsewhere')
    const update = Y.encodeStateAsUpdate(remoteDoc)
    remoteDoc.destroy()
    await fake.from('document_updates').upsert(
      {
        document_id: DOC_ID,
        server_seq: 1,
        space_id: SPACE_ID,
        encrypted_update: await sealCrdtPayload(
          dek,
          encodeUpdate(update),
          DOC_ID,
          1
        ),
        dek_epoch: 1,
        created_at: new Date(START).toISOString()
      },
      { onConflict: 'document_id' }
    )
    const openDoc = createDocumentDoc()
    registerOpenDocument(DOC_ID, openDoc)
    try {
      expect(await pullSpaceContent(ctx)).toBe(0)
      expect(openDoc.getText('body').toString()).toBe('from elsewhere')
      // The row still wins LWW: its local copy is not replaced.
      expect((await getDocument(db, DOC_ID))?.body).toBe('Local newer')
      const marker = await db.preferences.get(`doc_sync:${DOC_ID}`)
      expect(JSON.parse(marker!.value)).toMatchObject({ appliedSeq: 1 })
    } finally {
      unregisterOpenDocument(DOC_ID, openDoc)
      openDoc.destroy()
    }
  })

  it('uses the document cursor to fetch only newer updates', async () => {
    const { ctx, fake, dek } = await context()
    await seedRemote(fake, dek, {
      id: DOC_ID,
      metadata: { title: 'First', createdAt: START, updatedAt: START + 1000 },
      body: { content: 'first body' },
      updatedAt: START + 1000,
      seq: 1
    })
    expect(await pullSpaceContent(ctx)).toBe(1)
    fake.selectCalls.length = 0
    fake.queryLog.length = 0

    await fake.from('document_updates').upsert(
      {
        document_id: DOC_ID,
        server_seq: 2,
        space_id: SPACE_ID,
        encrypted_update: await sealDocumentContent(
          dek,
          { content: 'second body' },
          DOC_ID,
          1
        ),
        dek_epoch: 1,
        created_at: new Date(START + 2000).toISOString()
      },
      { onConflict: 'server_seq' }
    )

    expect(await pullSpaceContent(ctx)).toBe(1)
    expect((await getDocument(db, DOC_ID))?.body).toBe('second body')

    const updateQuery = fake.queryLog.find(
      (query) =>
        query.table === 'document_updates' &&
        query.columns?.includes('encrypted_update')
    )
    expect(updateQuery?.filters).toContainEqual({
      kind: 'gt',
      column: 'server_seq',
      value: 1
    })
  })

  it('applies a remote delete', async () => {
    const { ctx, fake, dek } = await context()
    await putDocument(db, makeDocument())
    await seedRemote(fake, dek, {
      id: DOC_ID,
      metadata: { title: 'First', createdAt: START, updatedAt: START + 10_000 },
      body: { content: 'Deleted' },
      updatedAt: START + 10_000,
      deletedAt: START + 10_000
    })

    expect(await pullSpaceContent(ctx)).toBe(1)
    expect((await db.documents.get(DOC_ID))?.deletedAt).toBe(START + 10_000)
  })

  it('skips metadata sealed with a missing epoch and reports a missing body epoch', async () => {
    const { ctx, fake, dek } = await context()
    const otherDek = await generateSpaceDek()
    await seedRemote(fake, otherDek, {
      id: 'rotated-metadata',
      metadata: { title: 'Hidden', createdAt: START, updatedAt: START },
      body: { content: 'Hidden' },
      updatedAt: START,
      epoch: 2
    })

    const report: SpaceContentReport = { unreadable: new Set() }
    expect(await pullSpaceContent(ctx, report)).toBe(0)
    expect([...report.unreadable]).toEqual(['rotated-metadata'])

    // Metadata readable, body sealed under an epoch this device lacks.
    await fake.from('documents').upsert(
      {
        id: 'rotated-body',
        space_id: SPACE_ID,
        encrypted_metadata: await sealDocumentContent(
          dek,
          { title: 'Partial', createdAt: START, updatedAt: START + 1000 },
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

    const bodyReport: SpaceContentReport = { unreadable: new Set() }
    expect(await pullSpaceContent(ctx, bodyReport)).toBe(0)
    expect([...bodyReport.unreadable]).toContain('rotated-body')
  })

  it('materialises the body from the projection a snapshot carries', async () => {
    const { ctx, fake, dek } = await context()
    const ydoc = createDocumentDoc()
    ydoc.getText('body').insert(0, 'snapshot body')
    const updatedAt = START + 2000

    await fake.from('documents').upsert(
      {
        id: 'compacted-doc',
        space_id: SPACE_ID,
        encrypted_metadata: await sealDocumentContent(
          dek,
          { title: 'Compacted', createdAt: START, updatedAt },
          'compacted-doc',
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
        document_id: 'compacted-doc',
        space_id: SPACE_ID,
        encrypted_snapshot: await sealCrdtPayload(
          dek,
          encodeState(ydoc, { content: 'snapshot body' }),
          'compacted-doc',
          1
        ),
        sequence: 5,
        dek_epoch: 1,
        updated_at: new Date(updatedAt).toISOString()
      },
      { onConflict: 'document_id' }
    )

    expect(await pullSpaceContent(ctx)).toBe(1)
    expect((await getDocument(db, 'compacted-doc'))?.body).toBe('snapshot body')
  })
})

describe('syncSpaceContent', () => {
  it('pulls before pushing, so a stale local copy does not overwrite the server', async () => {
    const { ctx, fake, dek } = await context()
    await putDocument(db, 
      makeDocument({ body: 'Stale local', updatedAt: START })
    )
    await seedRemote(fake, dek, {
      id: DOC_ID,
      metadata: {
        title: 'Remote',
        createdAt: START,
        updatedAt: START + 60_000
      },
      body: { content: 'Newer remote' },
      updatedAt: START + 60_000
    })

    expect(await syncSpaceContent(ctx)).toMatchObject({ applied: 1, pushed: 0 })
    expect((await getDocument(db, DOC_ID))?.body).toBe('Newer remote')
  })
})
