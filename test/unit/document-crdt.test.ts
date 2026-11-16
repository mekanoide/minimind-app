import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vite-plus/test'
import * as Y from 'yjs'
import {
  applyCrdtPayload,
  createDocumentDoc,
  registerOpenDocument,
  unregisterOpenDocument,
  encodeState,
  encodeUpdate,
  hasBodyContent,
  isCrdtPayload,
  openCrdtBlob,
  sealCrdtPayload
} from '../../app/services/document-crdt'
import {
  appendCrdtUpdate,
  catchUpDocumentCrdt,
  pullSpaceContent,
  pushDocumentById
} from '../../app/services/space-content-sync'
import type { SpaceContentContext } from '../../app/services/space-content-sync'
import { getLocalDatabase } from '../../app/services/db'
import { FakeSharingSupabase } from '../helpers/fakeSharingSupabase'
import { generateSpaceDek, sealDocumentContent } from '../../app/utils/sharing-crypto'

const db = getLocalDatabase()
const DOC_ID = 'note-1'
const SPACE_ID = 'space-1'

/**
 * Two independent syncs converge when they exchange their missing updates: this
 * is what the encrypted log does between two devices.
 */
function exchange(from: Y.Doc, to: Y.Doc): void {
  const update = Y.encodeStateAsUpdate(from, Y.encodeStateVector(to))
  Y.applyUpdate(to, update)
}

describe('document CRDT envelopes', () => {
  it('round-trips an update through the sealed log', async () => {
    const dek = await generateSpaceDek()
    const source = createDocumentDoc()
    const target = createDocumentDoc()
    let update: Uint8Array | null = null
    source.on('update', (value: Uint8Array) => {
      update = value
    })
    source.getText('body').insert(0, 'hello')

    const sealed = await sealCrdtPayload(
      dek,
      encodeUpdate(update!),
      DOC_ID,
      1
    )
    const opened = await openCrdtBlob(dek, sealed, DOC_ID, 1)
    expect(opened).not.toBeNull()
    applyCrdtPayload(target, opened!)

    expect(target.getText('body').toString()).toBe('hello')
  })

  it('returns null for a projection blob', async () => {
    const dek = await generateSpaceDek()
    const sealed = await sealDocumentContent(dek, { content: 'markdown' }, DOC_ID, 1)

    expect(await openCrdtBlob(dek, sealed, DOC_ID, 1)).toBeNull()
    expect(isCrdtPayload({ content: 'markdown' })).toBe(false)
    expect(isCrdtPayload({ y: 'abc' })).toBe(true)
  })

  it('binds the blob to its document: another id does not open', async () => {
    const dek = await generateSpaceDek()
    const sealed = await sealCrdtPayload(dek, { y: 'AAAA' }, DOC_ID, 1)

    expect(await openCrdtBlob(dek, sealed, 'other-note', 1)).toBeNull()
  })

  it('merges concurrent edits instead of overwriting them', () => {
    const alice = createDocumentDoc()
    const bob = createDocumentDoc()

    alice.getText('body').insert(0, 'hello ')
    exchange(alice, bob)
    // Concurrent: each writes at the end it knows.
    alice.getText('body').insert(alice.getText('body').length, 'from alice')
    bob.getText('body').insert(bob.getText('body').length, 'from bob')

    exchange(alice, bob)
    exchange(bob, alice)

    expect(alice.getText('body').toString()).toBe(bob.getText('body').toString())
    expect(alice.getText('body').toString()).toContain('from alice')
    expect(alice.getText('body').toString()).toContain('from bob')
  })

  it('reports whether the body fragment has content', () => {
    const doc = createDocumentDoc()
    expect(hasBodyContent(doc)).toBe(false)

    doc.transact(() => {
      const paragraph = new Y.XmlElement('paragraph')
      const text = new Y.XmlText()
      text.insert(0, 'text')
      paragraph.insert(0, [text])
      doc.getXmlFragment('body').insert(0, [paragraph])
    })

    expect(hasBodyContent(doc)).toBe(true)
  })
})

describe('catchUpDocumentCrdt', () => {
  async function context() {
    const fake = new FakeSharingSupabase()
    const dek = await generateSpaceDek()
    return { fake, dek, keyring: new Map([[1, dek]]) }
  }

  it('applies the log in order and reports no seed needed', async () => {
    const { fake, dek, keyring } = await context()

    // Three device updates, appended in order.
    const source = createDocumentDoc()
    const updates: Uint8Array[] = []
    source.on('update', (value: Uint8Array) => updates.push(value))
    source.getText('body').insert(0, 'one')
    source.getText('body').insert(3, ' two')
    source.getText('body').insert(8, ' three')

    for (const [index, update] of updates.entries()) {
      await fake.from('document_updates').upsert(
        {
          document_id: DOC_ID,
          server_seq: index + 1,
          space_id: SPACE_ID,
          encrypted_update: await sealCrdtPayload(
            dek,
            encodeUpdate(update),
            DOC_ID,
            1
          ),
          dek_epoch: 1,
          created_at: new Date(2026, 10, 8, 10, index).toISOString()
        },
        { onConflict: 'server_seq' }
      )
    }

    const doc = createDocumentDoc()
    const result = await catchUpDocumentCrdt({
      client: fake,
      documentId: DOC_ID,
      keyring,
      doc
    })

    expect(result).toEqual({ applied: 3, needsSeed: false })
    expect(doc.getText('body').toString()).toBe('one two three')
  })

  it('feeds an open editor during a sync pass', async () => {
    const { fake, dek, keyring } = await context()
    const remote = createDocumentDoc()
    remote.getText('body').insert(0, 'edited by the other account')

    // The projection and the CRDT update of that same save.
    await fake.from('documents').upsert(
      {
        id: DOC_ID,
        space_id: SPACE_ID,
        encrypted_metadata: await sealDocumentContent(
          dek,
          {
            kind: 'note',
            title: 'Shared note',
            favourite: false,
            labels: [],
            createdAt: Date.parse('2026-11-08T10:00:00.000Z'),
            updatedAt: Date.parse('2026-11-08T10:05:00.000Z')
          },
          DOC_ID,
          1
        ),
        dek_epoch: 1,
        created_at: '2026-11-08T10:00:00.000Z',
        updated_at: '2026-11-08T10:05:00.000Z',
        deleted_at: null
      },
      { onConflict: 'id' }
    )
    await fake.from('document_updates').upsert(
      {
        document_id: DOC_ID,
        server_seq: 1,
        space_id: SPACE_ID,
        encrypted_update: await sealCrdtPayload(
          dek,
          encodeState(remote),
          DOC_ID,
          1
        ),
        dek_epoch: 1,
        created_at: '2026-11-08T10:05:00.000Z'
      },
      { onConflict: 'server_seq' }
    )

    const openDoc = createDocumentDoc()
    registerOpenDocument(DOC_ID, openDoc)
    try {
      await pullSpaceContent({
        client: fake,
        database: db,
        spaceId: SPACE_ID,
        keyring,
        epoch: 1
      })

      expect(openDoc.getText('body').toString()).toBe(
        'edited by the other account'
      )
    } finally {
      unregisterOpenDocument(DOC_ID, openDoc)
    }
  })

  it('asks for a seed when the log only has projections', async () => {
    const { fake, dek, keyring } = await context()
    await fake.from('document_updates').upsert(
      {
        document_id: DOC_ID,
        server_seq: 1,
        space_id: SPACE_ID,
        encrypted_update: await sealDocumentContent(
          dek,
          { content: 'legacy markdown' },
          DOC_ID,
          1
        ),
        dek_epoch: 1,
        created_at: new Date(2026, 10, 8).toISOString()
      },
      { onConflict: 'server_seq' }
    )

    const result = await catchUpDocumentCrdt({
      client: fake,
      documentId: DOC_ID,
      keyring,
      doc: createDocumentDoc()
    })

    expect(result).toEqual({ applied: 0, needsSeed: true })
  })

  it('reports the sequence range of the log it read', async () => {
    const { fake, dek, keyring } = await context()
    const source = createDocumentDoc()
    const updates: Uint8Array[] = []
    source.on('update', (value: Uint8Array) => updates.push(value))
    source.getText('body').insert(0, 'one')
    source.getText('body').insert(3, ' two')

    for (const [index, update] of updates.entries()) {
      await fake.from('document_updates').upsert(
        {
          document_id: DOC_ID,
          server_seq: index + 1,
          space_id: SPACE_ID,
          encrypted_update: await sealCrdtPayload(
            dek,
            encodeUpdate(update),
            DOC_ID,
            1
          ),
          dek_epoch: 1,
          created_at: new Date(2026, 10, 8, 10, index).toISOString()
        },
        { onConflict: 'server_seq' }
      )
    }

    const report = { skipped: 0, maxSeq: 0, snapshotSeq: 0 }
    await catchUpDocumentCrdt(
      {
        client: fake,
        documentId: DOC_ID,
        keyring,
        doc: createDocumentDoc()
      },
      report
    )

    expect(report).toEqual({ skipped: 0, maxSeq: 2, snapshotSeq: 0 })
  })

  it('skips updates sealed with an epoch the device cannot open', async () => {
    const { fake, dek, keyring } = await context()
    const source = createDocumentDoc()
    source.getText('body').insert(0, 'hidden')
    await fake.from('document_updates').upsert(
      {
        document_id: DOC_ID,
        server_seq: 1,
        space_id: SPACE_ID,
        encrypted_update: await sealCrdtPayload(
          dek,
          encodeState(source),
          DOC_ID,
          2
        ),
        dek_epoch: 2,
        created_at: new Date(2026, 10, 8).toISOString()
      },
      { onConflict: 'server_seq' }
    )

    const doc = createDocumentDoc()
    const report = { skipped: 0, maxSeq: 0, snapshotSeq: 0 }
    const result = await catchUpDocumentCrdt(
      {
        client: fake,
        documentId: DOC_ID,
        keyring,
        doc
      },
      report
    )

    expect(result).toEqual({ applied: 0, needsSeed: true })
    expect(report).toEqual({ skipped: 1, maxSeq: 1, snapshotSeq: 0 })
    // `needsSeed` already read the body fragment, so the doc has no content.
    expect(hasBodyContent(doc)).toBe(false)
  })
})

describe('appendCrdtUpdate', () => {
  function ctx(fake: FakeSharingSupabase, dek: CryptoKey): SpaceContentContext {
    return {
      client: fake,
      database: db,
      spaceId: SPACE_ID,
      keyring: new Map([[1, dek]]),
      epoch: 1
    }
  }

  it('appends a sealed update for the current epoch', async () => {
    const fake = new FakeSharingSupabase()
    const dek = await generateSpaceDek()
    fake.rpcResults.set('append_document_updates', [{ server_seq: 4 }])

    expect(
      await appendCrdtUpdate(ctx(fake, dek), DOC_ID, { y: 'AAAA' })
    ).toBe(4)

    const call = fake.rpcCalls.find(
      (entry) => entry.fn === 'append_document_updates'
    )
    const args = call?.args as {
      p_document_id: string
      p_updates: Array<{ dek_epoch: number; client_seq: number }>
    }
    expect(args.p_document_id).toBe(DOC_ID)
    expect(args.p_updates[0]?.dek_epoch).toBe(1)
    expect(args.p_updates[0]?.client_seq).toBe(1)
  })

  it('does nothing without a key for the epoch', async () => {
    const fake = new FakeSharingSupabase()
    const dek = await generateSpaceDek()

    expect(
      await appendCrdtUpdate({ ...ctx(fake, dek), keyring: new Map() }, DOC_ID, {
        y: 'AAAA'
      })
    ).toBeNull()
    expect(fake.rpcCalls).toHaveLength(0)
  })

  it('rejects when the append returns no row', async () => {
    const fake = new FakeSharingSupabase()
    const dek = await generateSpaceDek()
    fake.rpcResults.set('append_document_updates', [])

    await expect(
      appendCrdtUpdate(ctx(fake, dek), DOC_ID, { y: 'AAAA' })
    ).rejects.toThrow('append_document_updates_empty')
  })

  it('refuses to publish a row that does not exist locally', async () => {
    const fake = new FakeSharingSupabase()
    const dek = await generateSpaceDek()

    expect(await pushDocumentById(ctx(fake, dek), 'notes', 'missing')).toBe(false)
  })
})
