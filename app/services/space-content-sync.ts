import type { Note } from '../../types/content'
import type { MinimindDB } from '../../types/database'
import type { Document } from '../../types/v6'
import {
  appendDocumentUpdates,
  getSpaceEpoch,
  loadSpaceKeyring
} from './sharing'
import type { SharingSupabaseClient } from './sharing'
import { openDocumentContent, sealDocumentContent } from '../utils/sharing-crypto'
import { notePreview } from '../utils/notes'

/**
 * Content of a shared Space (ticket 08, step 3: "synced migration, one Space at
 * a time").
 *
 * Notes keep living in the v5 `notes` table — the pages are not on Documents
 * yet — so this service is a bridge: the Space's notes are projected into
 * `documents` (metadata) plus `document_updates` (body), sealed with the Space
 * DEK, and remote changes are applied back into `notes`. When the views move to
 * Documents the bridge disappears; the server rows, the epoch AAD and the
 * per-device sequence already match the CRDT end state.
 *
 * Conflict rule until the CRDT lands: last writer wins per document, compared
 * on the wall-clock timestamp of the local row and the newest remote update.
 */

/** Sealed, non-body fields of a Document. */
export type DocumentMetadataPayload = {
  title: string
  favourite: boolean
  labels: string[]
  createdAt: number
  updatedAt: number
}

/** Sealed body of a Document: the whole note body until the CRDT merges it. */
export type DocumentBodyPayload = {
  body: string
}

export type SpaceContentContext = {
  client: SharingSupabaseClient
  database: MinimindDB
  spaceId: string
  /** epoch -> DEK, every epoch this device can read (after rotations too). */
  keyring: Map<number, CryptoKey>
  /** The Space's current epoch, the only one the server accepts for writes. */
  epoch: number
}

export type SpaceContentResult = {
  pushed: number
  applied: number
}

const DOC_SYNC_PREFIX = 'doc_sync:'
const CLIENT_ID_KEY = 'doc_client_id'
const CLIENT_SEQ_PREFIX = 'doc_client_seq:'

type SyncMarker = {
  /** `notes.updatedAt` last pushed (or applied): anything newer is pending. */
  pushedAt: number
  epoch: number
}

async function loadMarker(
  database: MinimindDB,
  documentId: string
): Promise<SyncMarker | null> {
  const row = await database.preferences.get(`${DOC_SYNC_PREFIX}${documentId}`)
  if (!row) return null
  try {
    return JSON.parse(row.value) as SyncMarker
  } catch {
    return null
  }
}

async function saveMarker(
  database: MinimindDB,
  documentId: string,
  marker: SyncMarker
): Promise<void> {
  const key = `${DOC_SYNC_PREFIX}${documentId}`
  await database.preferences.put({ key, value: JSON.stringify(marker) }, key)
}

/** Per-device idempotency key for `append_document_updates`. */
async function clientId(database: MinimindDB): Promise<string> {
  const row = await database.preferences.get(CLIENT_ID_KEY)
  if (row?.value) return row.value
  const id = crypto.randomUUID()
  await database.preferences.put({ key: CLIENT_ID_KEY, value: id }, CLIENT_ID_KEY)
  return id
}

/** Monotonic per-document sequence; the server dedupes on it. */
async function nextClientSeq(
  database: MinimindDB,
  documentId: string
): Promise<number> {
  const key = `${CLIENT_SEQ_PREFIX}${documentId}`
  const row = await database.preferences.get(key)
  const next = Number(row?.value ?? '0') + 1
  await database.preferences.put({ key, value: String(next) }, key)
  return next
}

function isoToMs(value: unknown): number {
  if (typeof value !== 'string') return 0
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? 0 : parsed
}

function msToIso(value: number): string {
  return new Date(value).toISOString()
}

/** Notes of the Space, including the softly deleted ones: deletion spreads. */
async function spaceNotes(
  database: MinimindDB,
  spaceId: string
): Promise<Note[]> {
  return database.notes.where('contextId').equals(spaceId).toArray()
}

/**
 * True when this device has a change the server has not seen: a new note, an
 * edit, a delete or a restore.
 */
async function isPending(
  database: MinimindDB,
  note: Note
): Promise<boolean> {
  const marker = await loadMarker(database, note.id)
  return marker === null || note.updatedAt > marker.pushedAt
}

/**
 * Pushes every local note of the Space that changed since the last push:
 * the metadata row (always) and one body update (unless the note is deleted).
 */
export async function pushSpaceNotes(
  ctx: SpaceContentContext
): Promise<number> {
  const dek = ctx.keyring.get(ctx.epoch)
  if (!dek) return 0

  const notes = await spaceNotes(ctx.database, ctx.spaceId)
  const pending = []
  for (const note of notes) {
    if (await isPending(ctx.database, note)) pending.push(note)
  }
  if (pending.length === 0) return 0

  const deviceId = await clientId(ctx.database)
  let pushed = 0

  for (const note of pending) {
    const metadata = await sealDocumentContent(
      dek,
      {
        title: note.title,
        favourite: note.favourite,
        labels: note.labels ?? [],
        createdAt: note.createdAt,
        updatedAt: note.updatedAt
      } satisfies DocumentMetadataPayload,
      note.id,
      ctx.epoch
    )

    const row: Record<string, unknown> = {
      id: note.id,
      space_id: ctx.spaceId,
      encrypted_metadata: metadata,
      dek_epoch: ctx.epoch,
      created_at: msToIso(note.createdAt),
      updated_at: msToIso(note.updatedAt),
      deleted_at: note.deletedAt === null ? null : msToIso(note.deletedAt)
    }
    const write = await ctx.client
      .from('documents')
      .upsert(row, { onConflict: 'id' })
    if (write.error) throw new Error(write.error.message ?? 'document_upsert')

    // A deleted note needs no body: the row's deleted_at is the signal.
    if (note.deletedAt === null) {
      const body = await sealDocumentContent(
        dek,
        { body: note.content } satisfies DocumentBodyPayload,
        note.id,
        ctx.epoch
      )
      await appendDocumentUpdates(ctx.client, {
        documentId: note.id,
        updates: [
          {
            client_id: deviceId,
            client_seq: await nextClientSeq(ctx.database, note.id),
            dek_epoch: ctx.epoch,
            encrypted_update: body
          }
        ]
      })
    }

    await saveMarker(ctx.database, note.id, {
      pushedAt: note.updatedAt,
      epoch: ctx.epoch
    })
    pushed++
  }

  return pushed
}

type RemoteDocument = {
  id: string
  space_id: string
  encrypted_metadata: string
  dek_epoch: number
  created_at: string
  updated_at: string
  deleted_at: string | null
}

type RemoteUpdate = {
  document_id: string
  server_seq: number
  encrypted_update: string
  dek_epoch: number
  created_at: string
}

type RemoteSnapshot = {
  document_id: string
  encrypted_snapshot: string
  sequence: number
  dek_epoch: number
  updated_at: string
}

/**
 * Applies the Space's remote documents that are newer than the local note.
 * A note with unsent local edits is left alone: the wall clock decides, and
 * equal timestamps keep the local copy.
 */
export async function pullSpaceNotes(
  ctx: SpaceContentContext
): Promise<number> {
  const [docsResult, updatesResult, snapshotsResult] = await Promise.all([
    ctx.client
      .from('documents')
      .select('id, space_id, encrypted_metadata, dek_epoch, created_at, updated_at, deleted_at')
      .eq('space_id', ctx.spaceId),
    ctx.client
      .from('document_updates')
      .select('document_id, server_seq, encrypted_update, dek_epoch, created_at')
      .eq('space_id', ctx.spaceId),
    ctx.client
      .from('document_snapshots')
      .select('document_id, encrypted_snapshot, sequence, dek_epoch, updated_at')
      .eq('space_id', ctx.spaceId)
  ])
  if (docsResult.error || updatesResult.error || snapshotsResult.error) {
    throw new Error('document_pull_failed')
  }

  const documents = (docsResult.data ?? []) as RemoteDocument[]
  const updates = (updatesResult.data ?? []) as RemoteUpdate[]
  const snapshots = (snapshotsResult.data ?? []) as RemoteSnapshot[]

  // Newest update per document; a snapshot supersedes what it covers.
  const latestUpdate = new Map<string, RemoteUpdate>()
  for (const update of updates) {
    const current = latestUpdate.get(update.document_id)
    if (!current || update.server_seq > current.server_seq) {
      latestUpdate.set(update.document_id, update)
    }
  }
  const latestSnapshot = new Map<string, RemoteSnapshot>()
  for (const snapshot of snapshots) {
    latestSnapshot.set(snapshot.document_id, snapshot)
  }

  let applied = 0

  for (const remote of documents) {
    const update = latestUpdate.get(remote.id)
    const snapshot = latestSnapshot.get(remote.id)
    // A snapshot supersedes every update it covers.
    const useSnapshot =
      snapshot !== undefined && (!update || snapshot.sequence >= update.server_seq)
    const bodyTime = useSnapshot
      ? isoToMs(snapshot.updated_at)
      : update
        ? isoToMs(update.created_at)
        : 0

    const effective = Math.max(isoToMs(remote.updated_at), bodyTime)

    const local = await ctx.database.notes.get(remote.id)
    if (local && effective <= local.updatedAt) continue

    const metadataDek = ctx.keyring.get(remote.dek_epoch)
    if (!metadataDek) {
      console.warn('[sharing] No key for document metadata epoch', remote.dek_epoch)
      continue
    }

    let metadata: DocumentMetadataPayload
    try {
      metadata = await openDocumentContent<DocumentMetadataPayload>(
        metadataDek,
        remote.encrypted_metadata,
        remote.id,
        remote.dek_epoch
      )
    } catch {
      console.warn('[sharing] Could not open document metadata', remote.id)
      continue
    }

    let body = local?.content ?? ''
    let markerEpoch = remote.dek_epoch
    if (snapshot !== undefined || update !== undefined) {
      const sealedBody = useSnapshot
        ? snapshot!.encrypted_snapshot
        : update!.encrypted_update
      const bodyEpoch = useSnapshot ? snapshot!.dek_epoch : update!.dek_epoch
      const bodyDek = ctx.keyring.get(bodyEpoch)
      if (!bodyDek) {
        console.warn('[sharing] No key for document body epoch', bodyEpoch)
        continue
      }
      try {
        const payload = await openDocumentContent<DocumentBodyPayload>(
          bodyDek,
          sealedBody,
          remote.id,
          bodyEpoch
        )
        body = payload.body
        markerEpoch = bodyEpoch
      } catch {
        console.warn('[sharing] Could not open document body', remote.id)
        continue
      }
    }

    const document: Document = {
      id: remote.id,
      spaceId: remote.space_id,
      title: metadata.title,
      body,
      status: null,
      due: null,
      priority: null,
      position: null,
      favourite: metadata.favourite,
      labels: metadata.labels ?? [],
      createdAt: metadata.createdAt ?? isoToMs(remote.created_at),
      updatedAt: effective,
      deletedAt: remote.deleted_at ? isoToMs(remote.deleted_at) : null,
      syncedAt: effective
    }

    // Keep the v6 projection in step so the future views see the same content.
    await ctx.database.documents.put(document)

    await ctx.database.notes.put({
      id: document.id,
      contextId: document.spaceId,
      title: document.title,
      content: document.body,
      preview: notePreview(document.body),
      favourite: document.favourite,
      labels: document.labels,
      createdAt: document.createdAt,
      updatedAt: effective,
      deletedAt: document.deletedAt,
      syncedAt: local?.syncedAt ?? null
    })

    // Record what was applied so the pulled copy is never pushed back.
    await saveMarker(ctx.database, document.id, {
      pushedAt: effective,
      epoch: markerEpoch
    })
    applied++
  }

  return applied
}

/**
 * The epochs and DEKs this device can use for a Space: the current epoch for
 * writes, and every epoch it holds a key for so older content stays readable.
 */
export async function loadSpaceContentKeys(
  client: SharingSupabaseClient,
  spaceId: string,
  privateKey: CryptoKey
): Promise<{ epoch: number; keyring: Map<number, CryptoKey> }> {
  const [epoch, keyring] = await Promise.all([
    getSpaceEpoch(client, spaceId),
    loadSpaceKeyring(client, spaceId, privateKey)
  ])
  return { epoch, keyring }
}

/** One pass: push local changes, then take what the other members wrote. */
export async function syncSpaceNotes(
  ctx: SpaceContentContext
): Promise<SpaceContentResult> {
  const pushed = await pushSpaceNotes(ctx)
  const applied = await pullSpaceNotes(ctx)
  return { pushed, applied }
}
