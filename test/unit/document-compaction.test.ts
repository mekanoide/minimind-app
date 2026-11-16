import { describe, expect, it } from 'vite-plus/test'
import {
  compactDocumentFromEditor
} from '../../app/services/document-compaction'
import type { CompactionInput } from '../../app/services/document-compaction'
import { createDocumentDoc } from '../../app/services/document-crdt'
import {
  generateSpaceDek,
  openDocumentContent
} from '../../app/utils/sharing-crypto'
import { FakeSharingSupabase } from '../helpers/fakeSharingSupabase'

const DOC_ID = 'note-1'

async function makeInput(
  overrides: Partial<CompactionInput> = {}
): Promise<{ fake: FakeSharingSupabase; input: CompactionInput; dek: CryptoKey }> {
  const fake = new FakeSharingSupabase()
  const dek = await generateSpaceDek()
  const doc = createDocumentDoc()
  doc.getText('body').insert(0, 'Body')
  return {
    fake,
    dek,
    input: {
      client: fake,
      documentId: DOC_ID,
      doc,
      dek,
      epoch: 1,
      projection: { content: 'Body' },
      coveredSeq: 7,
      ...overrides
    }
  }
}

type CompactArgs = {
  p_document_id: string
  p_covered_seq: number
  p_encrypted_snapshot: string
  p_dek_epoch: number
}

function compactArgs(fake: FakeSharingSupabase): CompactArgs {
  const call = fake.rpcCalls.find((entry) => entry.fn === 'compact_document')
  return call?.args as CompactArgs
}

describe('compactDocumentFromEditor', () => {
  it('seals the merged state and its projection into the snapshot', async () => {
    const { fake, input, dek } = await makeInput()

    expect(await compactDocumentFromEditor(input)).toBe('compacted')

    const args = compactArgs(fake)
    expect(args.p_document_id).toBe(DOC_ID)
    expect(args.p_covered_seq).toBe(7)
    expect(args.p_dek_epoch).toBe(1)

    const snapshot = await openDocumentContent<{
      y: string
      projection?: { content?: string }
    }>(dek, args.p_encrypted_snapshot, DOC_ID, 1)
    expect(snapshot.projection).toEqual({ content: 'Body' })
    expect(typeof snapshot.y).toBe('string')
    expect(snapshot.y.length).toBeGreaterThan(0)
  })

  it('skips an empty log without calling the RPC', async () => {
    const { fake, input } = await makeInput({ coveredSeq: 0 })

    expect(await compactDocumentFromEditor(input)).toBe('skipped')
    expect(fake.rpcCalls).toHaveLength(0)
  })

  it.each(['stale_snapshot', 'stale_epoch'])(
    'treats %s as another device having compacted first',
    async (message) => {
      const { fake, input } = await makeInput()
      fake.rpcErrors.set('compact_document', message)

      expect(await compactDocumentFromEditor(input)).toBe('stale')
    }
  )

  it('rejects on any other RPC failure', async () => {
    const { fake, input } = await makeInput()
    fake.rpcErrors.set('compact_document', 'permission_denied')

    await expect(compactDocumentFromEditor(input)).rejects.toThrow(
      'permission_denied'
    )
  })
})
