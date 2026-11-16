import type { Doc } from 'yjs'
import { encodeState, sealCrdtPayload } from './document-crdt'
import { compactDocument } from './sharing'
import type { SharingSupabaseClient } from './sharing'

/** Compact once this many log entries piled up behind the last snapshot. */
export const COMPACT_AFTER_UPDATES = 50
/** …or once editing has been idle this long. */
export const COMPACT_IDLE_MS = 30_000

export type CompactionInput = {
  client: SharingSupabaseClient
  documentId: string
  /** The merged body: the snapshot seals its full state. */
  doc: Doc
  dek: CryptoKey
  epoch: number
  /** Markdown projection of the same state: compaction deletes the old ones. */
  projection: { content: string }
  /** Highest server sequence the sealed state covers. */
  coveredSeq: number
}

export type CompactionOutcome = 'compacted' | 'stale' | 'skipped'

/**
 * Seals the merged Yjs state and its Markdown projection into the document's
 * snapshot, then lets the server delete every log entry the snapshot covers.
 *
 * `stale` is a success for the caller: another device compacted first, or the
 * Space rotated its key, so the log is bounded either way. Anything else is a
 * storage problem, never a content one: the log simply stays longer.
 */
export async function compactDocumentFromEditor(
  input: CompactionInput
): Promise<CompactionOutcome> {
  if (input.coveredSeq <= 0) return 'skipped'

  // Encoded before the first await so a caller may destroy the Y.Doc right
  // after calling this (the note editor does, on unmount).
  const snapshot = encodeState(input.doc, input.projection)
  const sealed = await sealCrdtPayload(
    input.dek,
    snapshot,
    input.documentId,
    input.epoch
  )

  try {
    await compactDocument(input.client, {
      documentId: input.documentId,
      coveredSeq: input.coveredSeq,
      encryptedSnapshot: sealed,
      dekEpoch: input.epoch
    })
    return 'compacted'
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : ''
    if (message.includes('stale_snapshot') || message.includes('stale_epoch')) {
      return 'stale'
    }
    throw cause
  }
}
