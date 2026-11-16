import * as Y from 'yjs'
import { arrayBufferToBase64, base64ToArrayBuffer } from '../utils/crypto'
import { openDocumentContent, sealDocumentContent } from '../utils/sharing-crypto'

/**
 * CRDT data plane for a shared document (ADR-0005, ticket 09).
 *
 * The body is a `Y.XmlFragment` bound to TipTap through `@tiptap/extension-
 * collaboration`. Its updates travel in the existing encrypted log
 * (`document_updates`), one envelope per change, so the server keeps carrying
 * opaque ciphertext and the epoch/AAD rules stay the same.
 *
 * A blob is either a CRDT update (`{ y: base64 }`) or a projection of the body
 * (`{ content }`, `{ description }`, `{ items }`). The projection is what the
 * v5 row shows (search, export, the other pages) and the CRDT is what merges
 * concurrent editions; both are appended per save.
 */

/** Fragment the TipTap collaboration extension binds to. */
export const DOCUMENT_BODY_FIELD = 'body'

/**
 * Markdown projection of the body, carried by a snapshot next to the Yjs state.
 * Compaction deletes the projection rows it covers, so the snapshot has to keep
 * one for the v5 row to materialise from.
 */
export type CrdtProjection = { content?: string }

/** Envelope of a Yjs update inside the encrypted log. */
export type CrdtPayload = { y: string; projection?: CrdtProjection }

/** Creates the Y.Doc a document's body lives in. */
export function createDocumentDoc(): Y.Doc {
  return new Y.Doc()
}

/** Encodes one Yjs update (from `doc.on('update', …)`) as a log payload. */
export function encodeUpdate(update: Uint8Array): CrdtPayload {
  return { y: arrayBufferToBase64(update) }
}

/**
 * Encodes the full state, for the first push of a document or a snapshot. A
 * snapshot also carries the body projection: compaction deletes the projection
 * rows it covers.
 */
export function encodeState(
  doc: Y.Doc,
  projection?: CrdtProjection
): CrdtPayload {
  const payload: CrdtPayload = {
    y: arrayBufferToBase64(Y.encodeStateAsUpdate(doc))
  }
  if (projection) payload.projection = projection
  return payload
}

/** True when a decrypted blob carries a CRDT update instead of a projection. */
export function isCrdtPayload(value: unknown): value is CrdtPayload {
  if (!value || typeof value !== 'object') return false
  const candidate = (value as { y?: unknown }).y
  return typeof candidate === 'string' && candidate.length > 0
}

/**
 * Applies a CRDT payload to the document. `origin` lets the caller tell its own
 * echoes apart (and avoid re-appending what it just sent).
 */
export function applyCrdtPayload(
  doc: Y.Doc,
  payload: CrdtPayload,
  origin: unknown = 'remote'
): void {
  Y.applyUpdate(doc, new Uint8Array(base64ToArrayBuffer(payload.y)), origin)
}

/** Seals a CRDT payload for the log, bound to this document and epoch. */
export async function sealCrdtPayload(
  dek: CryptoKey,
  payload: CrdtPayload,
  documentId: string,
  epoch: number
): Promise<string> {
  return sealDocumentContent(dek, payload, documentId, epoch)
}

/**
 * Opens one log blob. Returns `null` when the blob is not a CRDT payload
 * (a projection, or something this build does not understand), so callers can
 * fall back to the projection.
 */
export async function openCrdtBlob(
  dek: CryptoKey,
  sealed: string,
  documentId: string,
  epoch: number
): Promise<CrdtPayload | null> {
  let payload: unknown
  try {
    payload = await openDocumentContent<unknown>(dek, sealed, documentId, epoch)
  } catch {
    return null
  }
  return isCrdtPayload(payload) ? payload : null
}

/**
 * Documents currently open in an editor. The sync pass feeds them remote CRDT
 * updates: without a Broadcast transport yet, this is what makes two open
 * editors converge (Realtime on `document_updates` triggers the pass).
 */
const openDocuments = new Map<string, Y.Doc>()

export function registerOpenDocument(documentId: string, doc: Y.Doc): void {
  openDocuments.set(documentId, doc)
}

export function unregisterOpenDocument(documentId: string, doc?: Y.Doc): void {
  if (doc && openDocuments.get(documentId) !== doc) return
  openDocuments.delete(documentId)
}

export function getOpenDocument(documentId: string): Y.Doc | undefined {
  return openDocuments.get(documentId)
}

/** Whether the document body has any CRDT content yet. */
export function hasBodyContent(doc: Y.Doc): boolean {
  return doc.getXmlFragment(DOCUMENT_BODY_FIELD).length > 0
}
