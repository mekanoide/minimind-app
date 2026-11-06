import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  loadSpaceContentKeys,
  pullSpaceNotes,
  pushSpaceNotes,
  syncSpaceNotes
} from '../../app/services/space-content-sync'
import type { SpaceContentContext } from '../../app/services/space-content-sync'
import { getLocalDatabase } from '../../app/services/db'
import { FakeSharingSupabase } from '../helpers/fakeSharingSupabase'
import {
  generateSpaceDek,
  generateX25519Keypair,
  openDocumentContent,
  sealDocumentContent,
  wrapDekForRecipient
} from '../../app/utils/sharing-crypto'
import { exportPublicKey } from '../../app/utils/sharing-crypto'
import type { Note } from '../../types/content'
import type {
  DocumentBodyPayload,
  DocumentMetadataPayload
} from '../../app/services/space-content-sync'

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

function makeNote(overrides: Partial<Note> = {}): Note {
  return {
    id: NOTE_ID,
    contextId: SPACE_ID,
    title: 'First note',
    content: 'Body text',
    preview: 'Body text',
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
    title: string
    body: string
    updatedAt: number
    seq: number
  }
): Promise<void> {
  await fake.from('documents').upsert(
    {
      id: input.id,
      space_id: SPACE_ID,
      encrypted_metadata: await sealDocumentContent(
        dek,
        {
          title: input.title,
          favourite: false,
          labels: [],
          createdAt: input.updatedAt,
          updatedAt: input.updatedAt
        } satisfies DocumentMetadataPayload,
        input.id,
        1
      ),
      dek_epoch: 1,
      created_at: new Date(input.updatedAt).toISOString(),
      updated_at: new Date(input.updatedAt).toISOString(),
      deleted_at: null
    },
    { onConflict: 'id' }
  )
  await fake.from('document_updates').upsert(
    {
      document_id: input.id,
      server_seq: input.seq,
      space_id: SPACE_ID,
      encrypted_update: await sealDocumentContent(
        dek,
        { body: input.body } satisfies DocumentBodyPayload,
        input.id,
        1
      ),
      dek_epoch: 1,
      created_at: new Date(input.updatedAt).toISOString()
    },
    { onConflict: 'document_id' }
  )
}

beforeEach(async () => {
  await db.notes.clear()
  await db.documents.clear()
  await db.preferences.clear()
})

describe('pushSpaceNotes', () => {
  it('publishes the note metadata and body, then stops', async () => {
    const { ctx, fake, dek } = await context()
    fake.rpcResults.set('append_document_updates', [{ server_seq: 1 }])
    await db.notes.put(makeNote())

    expect(await pushSpaceNotes(ctx)).toBe(1)

    const row = [...fake.tables.get('documents')!.values()][0]!
    expect(row).toMatchObject({ id: NOTE_ID, space_id: SPACE_ID, dek_epoch: 1 })
    const metadata = await openDocumentContent<DocumentMetadataPayload>(
      dek,
      row.encrypted_metadata as string,
      NOTE_ID,
      1
    )
    expect(metadata).toMatchObject({ title: 'First note', updatedAt: START })

    const append = fake.rpcCalls.find(
      (call) => call.fn === 'append_document_updates'
    )
    const updates = append ? appendArgs(append).p_updates : []
    expect(updates).toHaveLength(1)
    expect(updates[0]).toMatchObject({ dek_epoch: 1, client_seq: 1 })
    expect(
      await openDocumentContent<DocumentBodyPayload>(
        dek,
        updates[0]!.encrypted_update as string,
        NOTE_ID,
        1
      )
    ).toEqual({ body: 'Body text' })

    // Nothing changed since the push: a second pass is a no-op.
    expect(await pushSpaceNotes(ctx)).toBe(0)
  })

  it('pushes an edit again with the next client sequence', async () => {
    const { ctx, fake } = await context()
    fake.rpcResults.set('append_document_updates', [{ server_seq: 1 }])
    await db.notes.put(makeNote({ updatedAt: START - 1000 }))
    await pushSpaceNotes(ctx)

    await db.notes.put(
      makeNote({ content: 'Edited body', updatedAt: START + 5000 })
    )
    expect(await pushSpaceNotes(ctx)).toBe(1)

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

    expect(await pushSpaceNotes(ctx)).toBe(1)

    const row = [...fake.tables.get('documents')!.values()][0]!
    expect(row.deleted_at).toBe(new Date(START + 9000).toISOString())
    expect(
      fake.rpcCalls.some((call) => call.fn === 'append_document_updates')
    ).toBe(false)
  })

  it('does nothing without a key for the current epoch', async () => {
    const { ctx } = await context()
    await db.notes.put(makeNote())

    expect(await pushSpaceNotes({ ...ctx, keyring: new Map() })).toBe(0)
    expect(await db.preferences.get('doc_sync:note-1')).toBeUndefined()
  })
})

describe('pullSpaceNotes', () => {
  it("materialises another member's note", async () => {
    const { ctx, fake, dek } = await context()
    await seedRemote(fake, dek, {
      id: 'remote-note',
      title: 'From the other account',
      body: 'Written elsewhere',
      updatedAt: START + 60_000,
      seq: 1
    })

    expect(await pullSpaceNotes(ctx)).toBe(1)

    const note = await db.notes.get('remote-note')
    expect(note).toMatchObject({
      id: 'remote-note',
      contextId: SPACE_ID,
      title: 'From the other account',
      content: 'Written elsewhere',
      preview: 'Written elsewhere',
      updatedAt: START + 60_000
    })
    // The v6 projection is kept for the future views.
    const document = await db.documents.get('remote-note')
    expect(document).toMatchObject({ spaceId: SPACE_ID, title: 'From the other account' })

    // A pulled note is not pushed back.
    expect(await pushSpaceNotes(ctx)).toBe(0)
  })

  it('keeps the newer local edit and ignores an older remote', async () => {
    const { ctx, fake, dek } = await context()
    await seedRemote(fake, dek, {
      id: NOTE_ID,
      title: 'Remote title',
      body: 'Remote body',
      updatedAt: START,
      seq: 1
    })
    await db.notes.put(
      makeNote({ content: 'Local newer', updatedAt: START + 30_000 })
    )

    expect(await pullSpaceNotes(ctx)).toBe(0)
    expect((await db.notes.get(NOTE_ID))?.content).toBe('Local newer')
  })

  it('applies a remote delete', async () => {
    const { ctx, fake, dek } = await context()
    await db.notes.put(makeNote({ updatedAt: START }))
    await seedRemote(fake, dek, {
      id: NOTE_ID,
      title: 'First note',
      body: 'Body text',
      updatedAt: START + 10_000,
      seq: 1
    })
    // Mark the row deleted on the server, as the other member's delete does.
    const rows = fake.tables.get('documents')!
    const row = rows.get(NOTE_ID)!
    rows.set(NOTE_ID, { ...row, deleted_at: new Date(START + 10_000).toISOString() })

    expect(await pullSpaceNotes(ctx)).toBe(1)
    expect((await db.notes.get(NOTE_ID))?.deletedAt).toBe(START + 10_000)
  })

  it('skips a document sealed with an epoch this device cannot open', async () => {
    const { ctx, fake, dek } = await context()
    await seedRemote(fake, dek, {
      id: 'rotated-note',
      title: 'Sealed after a rotation',
      body: 'Body',
      updatedAt: START + 1000,
      seq: 1
    })
    const rows = fake.tables.get('documents')!
    rows.set('rotated-note', { ...rows.get('rotated-note')!, dek_epoch: 2 })

    expect(await pullSpaceNotes(ctx)).toBe(0)
    expect(await db.notes.get('rotated-note')).toBeUndefined()
  })
})

describe('syncSpaceNotes', () => {
  it('pushes local changes and then applies the remote ones', async () => {
    const { ctx, fake, dek } = await context()
    fake.rpcResults.set('append_document_updates', [{ server_seq: 2 }])
    await db.notes.put(makeNote({ updatedAt: START }))
    await seedRemote(fake, dek, {
      id: 'remote-note',
      title: 'Remote',
      body: 'From elsewhere',
      updatedAt: START + 1000,
      seq: 1
    })

    expect(await syncSpaceNotes(ctx)).toEqual({ pushed: 1, applied: 1 })
    expect(await db.notes.get(NOTE_ID)).toBeTruthy()
    expect(await db.notes.get('remote-note')).toBeTruthy()
  })
})

describe('loadSpaceContentKeys', () => {
  it("reads the Space's current epoch and the keyring for every epoch held", async () => {
    const fake = new FakeSharingSupabase()
    const recipient = await generateX25519Keypair()
    const epochOne = await generateSpaceDek()
    const epochTwo = await generateSpaceDek()
    const publicKey = await exportPublicKey(recipient.publicKey)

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

    const keys = await loadSpaceContentKeys(
      fake,
      SPACE_ID,
      recipient.privateKey
    )
    expect(keys.epoch).toBe(2)
    expect([...keys.keyring.keys()].sort()).toEqual([1, 2])
  })
})
