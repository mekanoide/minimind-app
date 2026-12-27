import type {
  Document,
  DocumentSummary,
  DocumentType,
  TaskStatus
} from '../../types/v6'
import type { MinimindDB } from '../../types/database'
import { getDocument, putDocument } from './document-records'
import { appendDocumentUpdates, fetchAllRows } from './sharing'
import type {
  SharingQueryBuilder,
  SharingSupabaseClient
} from './sharing'
import { openDocumentContent, sealDocumentContent } from '../utils/sharing-crypto'
import { escapeMarkdown } from '../utils/migration'
import {
  applyCrdtPayload,
  getOpenDocument,
  hasBodyContent,
  isCrdtPayload,
  openCrdtBlob,
  sealCrdtPayload
} from './document-crdt'
import type { CrdtPayload } from './document-crdt'
import type { Doc } from 'yjs'

/**
 * Content of a published Space (ticket 08, phases 2–3).
 *
 * Documents are the local source of truth. The Space DEK seals the non-body
 * fields into `documents.encrypted_metadata`, the content seals into
 * `document_updates` rows, and remote changes are applied straight into
 * `documents`. Personal Spaces use the same channel since ticket 08 phase 1
 * published them; the v5 tables are a frozen rollback copy until phase 5.
 *
 * Conflict rule until the CRDT lands: last writer wins per document, compared
 * on the wall-clock timestamp of the local row and the newest remote update.
 */

/**
 * Sealed, non-body fields of a Document. The `kind`/`completed`/`dueDate`
 * fields are read for documents published by the v5 bridge; new writes use the
 * Document fields only.
 */
export type DocumentMetadataPayload = {
  type?: DocumentType
  title?: string
  favourite?: boolean
  labels?: string[]
  status?: string | null
  due?: number | null
  priority?: boolean | string | null
  position?: number | null
  /** Legacy v5 payloads. */
  kind?: 'note' | 'task' | 'list' | 'entry'
  completed?: boolean
  dueDate?: number | null
  createdAt: number
  updatedAt: number
}

/** Sealed content of a Document: the body until the CRDT merges it. */
export type DocumentBodyPayload = {
  content?: string
  /** Legacy v5 list payload. */
  items?: LegacyListItem[]
  description?: string
}

type LegacyListItem = {
  title: string
  description?: string
  checked?: boolean
  position: number
  url?: string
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
  /** Documents the pass could not read: sealed with a key this device lacks. */
  unreadable: number
}

/** Filled by a pass so the caller can surface what it could not read. */
export type SpaceContentReport = { unreadable: Set<string> }

/** Sequence bookkeeping of one document's catch-up, for the compaction timers. */
export type CatchUpReport = {
  /** Blobs skipped because this device has no key for their epoch. */
  skipped: number
  /** Highest sequence the log held when it was read (0 when empty). */
  maxSeq: number
  /** Sequence the current snapshot covers (0 without a snapshot). */
  snapshotSeq: number
}

export const DOC_SYNC_PREFIX = 'doc_sync:'
const CLIENT_ID_KEY = 'doc_client_id'
export const CLIENT_SEQ_PREFIX = 'doc_client_seq:'

type SyncMarker = {
  /** `updatedAt` last pushed (or applied): anything newer is pending. */
  pushedAt: number
  epoch: number
  /** Highest log sequence resolved for this Document (applied or LWW-skipped). */
  appliedSeq?: number
  /** Highest snapshot sequence resolved for this Document. */
  snapshotSeq?: number
  /** Digest of the last body projection pushed, to skip metadata-only pushes. */
  bodyDigest?: string
}

// ---------------------------------------------------------------------------
// Narrowing helpers: the decrypted payload comes from another device, so every
// field is checked before it reaches a local row.
// ---------------------------------------------------------------------------

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function bool(value: unknown): boolean {
  return value === true
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : []
}

function legacyListItems(value: unknown): LegacyListItem[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return []
    const item = entry as Record<string, unknown>
    return [
      {
        title: text(item.title),
        ...(typeof item.description === 'string'
          ? { description: item.description }
          : {}),
        ...(typeof item.checked === 'boolean' ? { checked: item.checked } : {}),
        position: typeof item.position === 'number' ? item.position : 0,
        ...(typeof item.url === 'string' ? { url: item.url } : {})
      }
    ]
  })
}

function priority(value: unknown): Document['priority'] {
  // Legacy payloads carried the old three-level strings.
  return value === true || value === 'high'
}

function typeOf(metadata: DocumentMetadataPayload): DocumentType {
  if (
    metadata.type === 'document' ||
    metadata.type === 'journal' ||
    metadata.type === 'task'
  ) {
    return metadata.type
  }
  if (metadata.kind === 'task') return 'task'
  if (metadata.kind === 'entry') return 'journal'
  return 'document'
}

function statusOf(
  metadata: DocumentMetadataPayload
): TaskStatus {
  if (
    metadata.status === 'idea' ||
    metadata.status === 'todo' ||
    metadata.status === 'doing' ||
    metadata.status === 'done'
  ) {
    return metadata.status
  }
  if (metadata.completed === true) return 'done'
  if (metadata.completed === false) return 'todo'
  return 'idea'
}

/** Rebuilds a checklist from a v5 list payload. */
function legacyListBody(items: LegacyListItem[]): string {
  return [...items]
    .sort((a, b) => a.position - b.position)
    .map((item) => {
      const lines = [`- ${item.checked ? '[x]' : '[ ]'} ${escapeMarkdown(item.title)}`]
      if (item.description) lines.push(`  ${escapeMarkdown(item.description)}`)
      if (item.url) lines.push(`  ${escapeMarkdown(item.url)}`)
      return lines.join('\n')
    })
    .join('\n')
}

// ---------------------------------------------------------------------------
// The Document payload
// ---------------------------------------------------------------------------

function metadataOf(document: Document): DocumentMetadataPayload {
  return {
    type: document.type,
    title: document.title,
    favourite: document.favourite,
    labels: document.labels,
    status: document.status,
    due: document.due,
    priority: document.priority,
    position: document.position,
    createdAt: document.createdAt,
    updatedAt: document.updatedAt
  }
}

function bodyOf(document: Document): DocumentBodyPayload {
  return { content: document.body }
}

function documentFromRemote(input: {
  id: string
  spaceId: string
  createdAt: number
  updatedAt: number
  deletedAt: number | null
  syncedAt: number | null
  metadata: DocumentMetadataPayload
  body: DocumentBodyPayload
}): Document {
  const items = legacyListItems(input.body.items)
  const body =
    text(input.body.content) ||
    text(input.body.description) ||
    legacyListBody(items)
  const type = typeOf(input.metadata)
  const isTask = type === 'task'

  return {
    id: input.id,
    spaceId: input.spaceId,
    type,
    title: text(input.metadata.title),
    body,
    status: isTask ? statusOf(input.metadata) : null,
    due: isTask
      ? numberOrNull(input.metadata.due ?? input.metadata.dueDate)
      : null,
    priority: isTask ? priority(input.metadata.priority) : false,
    position: isTask ? numberOrNull(input.metadata.position) : null,
    favourite: bool(input.metadata.favourite),
    labels: stringArray(input.metadata.labels),
    createdAt: input.createdAt,
    updatedAt: input.updatedAt,
    deletedAt: input.deletedAt,
    syncedAt: input.syncedAt
  }
}

// ---------------------------------------------------------------------------
// Local state
// ---------------------------------------------------------------------------

function parseMarkerValue(value: string | undefined): SyncMarker | null {
  if (!value) return null
  try {
    return JSON.parse(value) as SyncMarker
  } catch {
    return null
  }
}

async function loadMarker(
  database: MinimindDB,
  documentId: string
): Promise<SyncMarker | null> {
  const row = await database.preferences.get(`${DOC_SYNC_PREFIX}${documentId}`)
  return parseMarkerValue(row?.value)
}

async function saveMarker(
  database: MinimindDB,
  documentId: string,
  marker: SyncMarker
): Promise<void> {
  const key = `${DOC_SYNC_PREFIX}${documentId}`
  await database.preferences.put({ key, value: JSON.stringify(marker) }, key)
}

async function saveMarkers(
  database: MinimindDB,
  entries: Array<{ id: string; marker: SyncMarker }>
): Promise<void> {
  if (entries.length === 0) return
  await database.preferences.bulkPut(
    entries.map(({ id, marker }) => ({
      key: `${DOC_SYNC_PREFIX}${id}`,
      value: JSON.stringify(marker)
    }))
  )
}

/** Stable digest of a Markdown body, so metadata-only pushes skip the log. */
async function digestBody(body: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body))
  return [...new Uint8Array(hash)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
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

export function isoToMs(value: unknown): number {
  if (typeof value !== 'string') return 0
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? 0 : parsed
}

export function msToIso(value: number): string {
  return new Date(value).toISOString()
}

/** Summaries of the Space, tombstones included: a delete has to spread. */
async function spaceDocuments(
  database: MinimindDB,
  spaceId: string
): Promise<DocumentSummary[]> {
  return database.documents.where('spaceId').equals(spaceId).toArray()
}

/**
 * True when this device has a change the server has not seen: a new Document,
 * an edit, a delete or a restore.
 */
async function isPending(
  database: MinimindDB,
  document: Pick<Document, 'id' | 'updatedAt'>
): Promise<boolean> {
  const marker = await loadMarker(database, document.id)
  return marker === null || document.updatedAt > marker.pushedAt
}

/**
 * Documents this device has not pushed yet: no marker, or an edit/delete newer
 * than the last pushed timestamp. Used by the logout guard and diagnostics.
 */
export async function countPendingDocuments(
  database: MinimindDB,
  spaceId?: string
): Promise<number> {
  const documents = spaceId
    ? await database.documents.where('spaceId').equals(spaceId).toArray()
    : await database.documents.toArray()
  let pending = 0
  for (const document of documents) {
    if (await isPending(database, document)) pending++
  }
  return pending
}

async function sealMetadataRow(
  ctx: SpaceContentContext,
  document: Document,
  dek: CryptoKey
): Promise<Record<string, unknown>> {
  const metadata = await sealDocumentContent(
    dek,
    metadataOf(document),
    document.id,
    ctx.epoch
  )
  return {
    id: document.id,
    space_id: ctx.spaceId,
    encrypted_metadata: metadata,
    dek_epoch: ctx.epoch,
    created_at: msToIso(document.createdAt),
    updated_at: msToIso(document.updatedAt),
    deleted_at: document.deletedAt === null ? null : msToIso(document.deletedAt)
  }
}

/** Appends one sealed Markdown projection and returns its server sequence. */
async function appendBodyProjection(
  ctx: SpaceContentContext,
  document: Document,
  dek: CryptoKey,
  deviceId: string
): Promise<number | undefined> {
  const body = await sealDocumentContent(
    dek,
    bodyOf(document),
    document.id,
    ctx.epoch
  )
  const appended = await appendDocumentUpdates(ctx.client, {
    documentId: document.id,
    updates: [
      {
        client_id: deviceId,
        client_seq: await nextClientSeq(ctx.database, document.id),
        dek_epoch: ctx.epoch,
        encrypted_update: body
      }
    ]
  })
  return Array.isArray(appended) ? appended[0]?.server_seq : undefined
}

/**
 * Publishes one Document: the metadata row (always) and the body projection
 * (unless the Document is deleted), then records what the server now has.
 */
async function pushDocumentRow(
  ctx: SpaceContentContext,
  document: Document,
  dek: CryptoKey,
  deviceId: string
): Promise<void> {
  const write = await ctx.client
    .from('documents')
    .upsert(await sealMetadataRow(ctx, document, dek), { onConflict: 'id' })
  if (write.error) throw new Error(write.error.message ?? 'document_upsert')

  // A deleted Document needs no body: the row's deleted_at is the signal.
  let appendedSeq: number | undefined
  let bodyDigest: string | undefined
  if (document.deletedAt === null) {
    bodyDigest = await digestBody(document.body)
    appendedSeq = await appendBodyProjection(ctx, document, dek, deviceId)
  }

  const previous = await loadMarker(ctx.database, document.id)
  await saveMarker(ctx.database, document.id, {
    pushedAt: document.updatedAt,
    epoch: ctx.epoch,
    appliedSeq: Math.max(previous?.appliedSeq ?? 0, appendedSeq ?? 0),
    snapshotSeq: previous?.snapshotSeq ?? 0,
    ...(bodyDigest === undefined ? {} : { bodyDigest })
  })
}

/** Publishes one Document by id, whatever its pending state. */
export async function pushDocumentById(
  ctx: SpaceContentContext,
  id: string
): Promise<boolean> {
  const dek = ctx.keyring.get(ctx.epoch)
  if (!dek) return false
  const document = await getDocument(ctx.database, id)
  if (!document) return false
  await pushDocumentRow(ctx, document, dek, await clientId(ctx.database))
  return true
}

/**
 * Appends one Yjs update for a Document, and reports the server sequence it got
 * so the editor can compact the log behind it. The `documents` row must exist,
 * so a first edit that races the bridge's own push retries once after
 * publishing it. `null` means there is no key for the current epoch.
 */
export async function appendCrdtUpdate(
  ctx: SpaceContentContext,
  documentId: string,
  payload: CrdtPayload
): Promise<number | null> {
  const dek = ctx.keyring.get(ctx.epoch)
  if (!dek) return null

  const sealed = await sealCrdtPayload(dek, payload, documentId, ctx.epoch)
  const send = async () =>
    appendDocumentUpdates(ctx.client, {
      documentId,
      updates: [
        {
          client_id: await clientId(ctx.database),
          client_seq: await nextClientSeq(ctx.database, documentId),
          dek_epoch: ctx.epoch,
          encrypted_update: sealed
        }
      ]
    })
  const sequenceOf = (rows: Array<{ server_seq: number }>): number => {
    const sequence = rows[0]?.server_seq
    if (typeof sequence !== 'number') {
      throw new Error('append_document_updates_empty')
    }
    return sequence
  }

  try {
    return sequenceOf(await send())
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : ''
    if (!message.includes('document_not_found')) throw cause
    await pushDocumentById(ctx, documentId)
    return sequenceOf(await send())
  }
}

/**
 * Applies a document's CRDT blobs to a Y.Doc: the snapshot first, then every
 * update the snapshot does not cover, oldest first. Blobs that are projections
 * are passed over; blobs sealed with an epoch this device cannot open are
 * skipped and counted, never guessed.
 */
async function applyBlobsToDoc(
  keyring: Map<number, CryptoKey>,
  documentId: string,
  doc: Doc,
  snapshot: RemoteSnapshot | undefined,
  updates: RemoteUpdate[]
): Promise<{ applied: number; skipped: number }> {
  let applied = 0
  let skipped = 0

  if (snapshot) {
    const dek = keyring.get(snapshot.dek_epoch)
    if (!dek) skipped++
    const payload = dek
      ? await openCrdtBlob(
          dek,
          snapshot.encrypted_snapshot,
          documentId,
          snapshot.dek_epoch
        )
      : null
    if (payload) {
      applyCrdtPayload(doc, payload, 'remote-snapshot')
      applied++
    }
  }

  const ordered = [...updates].sort((a, b) => a.server_seq - b.server_seq)
  for (const update of ordered) {
    if (snapshot && update.server_seq <= snapshot.sequence) continue
    const dek = keyring.get(update.dek_epoch)
    if (!dek) {
      console.warn('[sharing] No key for CRDT update epoch', update.dek_epoch)
      skipped++
      continue
    }
    const payload = await openCrdtBlob(
      dek,
      update.encrypted_update,
      documentId,
      update.dek_epoch
    )
    if (!payload) continue
    applyCrdtPayload(doc, payload, 'remote')
    applied++
  }

  return { applied, skipped }
}

/**
 * Rebuilds a document's body from the log: the snapshot first, then every
 * update it does not cover. Returns whether the local Markdown has to seed the
 * Y.Doc (no CRDT blob yet, e.g. content written before the CRDT landed).
 */
export async function catchUpDocumentCrdt(
  ctx: {
    client: SharingSupabaseClient
    documentId: string
    keyring: Map<number, CryptoKey>
    doc: Doc
  },
  report?: CatchUpReport
): Promise<{ applied: number; needsSeed: boolean }> {
  const [snapshotResult, updatesResult] = await Promise.all([
    ctx.client
      .from('document_snapshots')
      .select('document_id, encrypted_snapshot, sequence, dek_epoch, updated_at')
      .eq('document_id', ctx.documentId)
      .maybeSingle(),
    ctx.client
      .from('document_updates')
      .select('document_id, server_seq, encrypted_update, dek_epoch, created_at')
      .eq('document_id', ctx.documentId)
  ])
  if (updatesResult.error) throw new Error('document_catch_up_failed')

  const snapshot = (snapshotResult.data as unknown as RemoteSnapshot | null) ?? undefined
  const updates = (updatesResult.data ?? []) as unknown as RemoteUpdate[]
  const { applied, skipped } = await applyBlobsToDoc(
    ctx.keyring,
    ctx.documentId,
    ctx.doc,
    snapshot,
    updates
  )

  if (report) {
    report.skipped = skipped
    report.snapshotSeq = snapshot?.sequence ?? 0
    report.maxSeq = updates.reduce(
      (max, update) => Math.max(max, update.server_seq),
      report.snapshotSeq
    )
  }

  return { applied, needsSeed: applied === 0 && !hasBodyContent(ctx.doc) }
}

/**
 * Pushes every Document of the Space that changed since the last push: one
 * batched metadata upsert, then one body projection per Document whose body
 * actually changed (metadata-only edits skip the append), and markers in one
 * local write.
 */
export async function pushSpaceContent(
  ctx: SpaceContentContext
): Promise<number> {
  const dek = ctx.keyring.get(ctx.epoch)
  if (!dek) return 0

  const pending: Array<{
    document: Document
    previous: SyncMarker | null
  }> = []
  for (const summary of await spaceDocuments(ctx.database, ctx.spaceId)) {
    if (!(await isPending(ctx.database, summary))) continue
    const content =
      summary.deletedAt === null
        ? await ctx.database.document_bodies.get(summary.id)
        : undefined
    const document: Document = { ...summary, body: content?.body ?? '' }
    pending.push({
      document,
      previous: await loadMarker(ctx.database, summary.id)
    })
  }
  if (pending.length === 0) return 0

  const metadataRows = await Promise.all(
    pending.map(({ document }) => sealMetadataRow(ctx, document, dek))
  )
  const write = await ctx.client
    .from('documents')
    .upsert(metadataRows, { onConflict: 'id' })
  if (write.error) throw new Error(write.error.message ?? 'document_upsert')

  const deviceId = await clientId(ctx.database)
  const markers: Array<{ id: string; marker: SyncMarker }> = []

  for (const { document, previous } of pending) {
    let appendedSeq: number | undefined
    let bodyDigest: string | undefined
    if (document.deletedAt === null) {
      bodyDigest = await digestBody(document.body)
      if (previous?.bodyDigest !== bodyDigest) {
        appendedSeq = await appendBodyProjection(ctx, document, dek, deviceId)
      }
    }
    markers.push({
      id: document.id,
      marker: {
        pushedAt: document.updatedAt,
        epoch: ctx.epoch,
        appliedSeq: Math.max(previous?.appliedSeq ?? 0, appendedSeq ?? 0),
        snapshotSeq: previous?.snapshotSeq ?? 0,
        ...(document.deletedAt === null && bodyDigest !== undefined
          ? { bodyDigest }
          : {})
      }
    })
  }

  await saveMarkers(ctx.database, markers)
  return pending.length
}

/**
 * Newest blob that carries a body projection: the updates newest-first, then
 * the snapshot.
 *
 * Compaction deletes the projection rows it covers, so a snapshot carries the
 * projection of the state it seals (a combined `{ y, projection }` envelope).
 * Walking the log first keeps a projection written after the snapshot winning
 * over the older one, and the snapshot closing the walk covers the compacted
 * case.
 */
async function findProjectionBlob(
  keyring: Map<number, CryptoKey>,
  documentId: string,
  snapshot: RemoteSnapshot | undefined,
  updatesNewestFirst: RemoteUpdate[],
  report?: SpaceContentReport
): Promise<{ payload: DocumentBodyPayload; epoch: number } | null> {
  const candidates: Array<{ sealed: string; epoch: number }> = []
  for (const update of updatesNewestFirst) {
    if (snapshot && update.server_seq <= snapshot.sequence) continue
    candidates.push({ sealed: update.encrypted_update, epoch: update.dek_epoch })
  }
  if (snapshot) {
    candidates.push({
      sealed: snapshot.encrypted_snapshot,
      epoch: snapshot.dek_epoch
    })
  }

  for (const candidate of candidates) {
    const dek = keyring.get(candidate.epoch)
    if (!dek) {
      console.warn('[sharing] No key for document projection epoch', candidate.epoch)
      report?.unreadable.add(documentId)
      continue
    }
    try {
      const payload = await openDocumentContent<unknown>(
        dek,
        candidate.sealed,
        documentId,
        candidate.epoch
      )
      if (isCrdtPayload(payload)) {
        // A combined snapshot: the projection of the state the log was
        // compacted into.
        if (payload.projection) {
          return {
            payload: payload.projection as DocumentBodyPayload,
            epoch: candidate.epoch
          }
        }
        continue
      }
      return {
        payload: (payload ?? {}) as DocumentBodyPayload,
        epoch: candidate.epoch
      }
    } catch {
      continue
    }
  }
  return null
}

type RemoteDocumentHeader = {
  id: string
  space_id: string
  dek_epoch: number
  created_at: string
  updated_at: string
  deleted_at: string | null
}

type RemoteDocumentRow = RemoteDocumentHeader & {
  encrypted_metadata: string
}

type RemoteUpdateHeader = {
  document_id: string
  server_seq: number
  dek_epoch: number
  created_at: string
}

type RemoteUpdate = RemoteUpdateHeader & {
  encrypted_update: string
}

type RemoteSnapshotHeader = {
  document_id: string
  sequence: number
  dek_epoch: number
  updated_at: string
}

type RemoteSnapshot = RemoteSnapshotHeader & {
  encrypted_snapshot: string
}

type PullPlan = {
  header: RemoteDocumentHeader
  local: DocumentSummary | undefined
  marker: SyncMarker | null
  snapshot: RemoteSnapshotHeader | undefined
  effective: number
  /** Updates at or below this sequence are covered by the snapshot or cursor. */
  updateThreshold: number
  needSnapshot: boolean
  needBody: boolean
  nextAppliedSeq: number
  nextSnapshotSeq: number
}

function documentHeaderQuery(
  ctx: SpaceContentContext,
  columns: string,
  ids?: string[]
): () => SharingQueryBuilder {
  return () => {
    let query = ctx.client
      .from('documents')
      .select(columns)
      .eq('space_id', ctx.spaceId)
    if (ids) query = query.in('id', ids)
    return query.order('id')
  }
}

/**
 * Applies the Space's remote documents that are newer than the local row.
 * A row with unsent local edits is left alone: the wall clock decides, and
 * equal timestamps keep the local copy.
 *
 * The pull is incremental: lightweight headers are read first, metadata and
 * body ciphertext are fetched only for Documents that need applying, and each
 * Document's cursor in `doc_sync:<id>` skips log entries already resolved.
 */
export async function pullSpaceContent(
  ctx: SpaceContentContext,
  report?: SpaceContentReport
): Promise<number> {
  const [documentHeaders, updateHeaders, snapshotHeaders] = await Promise.all([
    fetchAllRows<RemoteDocumentHeader>(
      documentHeaderQuery(
        ctx,
        'id, space_id, dek_epoch, created_at, updated_at, deleted_at'
      ),
      'document_pull_failed'
    ),
    fetchAllRows<RemoteUpdateHeader>(
      () =>
        ctx.client
          .from('document_updates')
          .select('document_id, server_seq, dek_epoch, created_at')
          .eq('space_id', ctx.spaceId)
          .order('document_id')
          .order('server_seq'),
      'document_pull_failed'
    ),
    fetchAllRows<RemoteSnapshotHeader>(
      () =>
        ctx.client
          .from('document_snapshots')
          .select('document_id, sequence, dek_epoch, updated_at')
          .eq('space_id', ctx.spaceId)
          .order('document_id'),
      'document_pull_failed'
    )
  ])

  // Every update header per document, newest first: latest timestamp and
  // projection lookups both read them in that order.
  const updatesByDocument = new Map<string, RemoteUpdateHeader[]>()
  for (const update of updateHeaders) {
    const list = updatesByDocument.get(update.document_id) ?? []
    list.push(update)
    updatesByDocument.set(update.document_id, list)
  }
  for (const list of updatesByDocument.values()) {
    list.sort((a, b) => b.server_seq - a.server_seq)
  }
  const latestUpdate = new Map<string, RemoteUpdateHeader>()
  for (const [documentId, list] of updatesByDocument) {
    const newest = list[0]
    if (newest) latestUpdate.set(documentId, newest)
  }
  const latestSnapshot = new Map<string, RemoteSnapshotHeader>()
  for (const snapshot of snapshotHeaders) {
    latestSnapshot.set(snapshot.document_id, snapshot)
  }

  const ids = documentHeaders.map((document) => document.id)
  const [localDocs, markerRows] = await Promise.all([
    ctx.database.documents.bulkGet(ids),
    ctx.database.preferences.bulkGet(ids.map((id) => `${DOC_SYNC_PREFIX}${id}`))
  ])
  const localById = new Map<string, DocumentSummary>()
  localDocs.forEach((document) => {
    if (document) localById.set(document.id, document)
  })
  const markerById = new Map<string, SyncMarker | null>()
  ids.forEach((id, index) => {
    markerById.set(id, parseMarkerValue(markerRows[index]?.value))
  })

  const plans: PullPlan[] = []
  /**
   * Open editors whose local row wins the LWW rule but whose Y.Doc still needs
   * the remote CRDT updates: a local edit is newer than the row, not a reason
   * to stop merging concurrent changes into the body.
   */
  const openDocCatchUps: Array<{
    header: RemoteDocumentHeader
    marker: SyncMarker | null
    snapshot: RemoteSnapshotHeader | undefined
    needsSnapshot: boolean
    updates: RemoteUpdateHeader[]
    threshold: number
    nextAppliedSeq: number
    nextSnapshotSeq: number
  }> = []
  let applied = 0

  for (const header of documentHeaders) {
    const local = localById.get(header.id)
    const marker = markerById.get(header.id) ?? null
    const update = latestUpdate.get(header.id)
    const snapshot = latestSnapshot.get(header.id)
    // A snapshot supersedes every update it covers.
    const useSnapshot =
      snapshot !== undefined && (!update || snapshot.sequence >= update.server_seq)
    const bodyTime = useSnapshot
      ? isoToMs(snapshot.updated_at)
      : update
        ? isoToMs(update.created_at)
        : 0
    const effective = Math.max(isoToMs(header.updated_at), bodyTime)
    const latestSeq = Math.max(update?.server_seq ?? 0, snapshot?.sequence ?? 0)
    const nextAppliedSeq = Math.max(marker?.appliedSeq ?? 0, latestSeq)
    const nextSnapshotSeq = Math.max(
      marker?.snapshotSeq ?? 0,
      snapshot?.sequence ?? 0
    )

    if (local && effective <= local.updatedAt) {
      const openDoc = getOpenDocument(header.id)
      if (openDoc) {
        const threshold = Math.max(
          marker?.appliedSeq ?? 0,
          snapshot?.sequence ?? 0
        )
        const needsSnapshot =
          snapshot !== undefined &&
          snapshot.sequence > (marker?.snapshotSeq ?? 0)
        const pending = (updatesByDocument.get(header.id) ?? []).filter(
          (candidate) => candidate.server_seq > threshold
        )
        if (needsSnapshot || pending.length > 0) {
          openDocCatchUps.push({
            header,
            marker,
            snapshot,
            needsSnapshot,
            updates: pending,
            threshold,
            nextAppliedSeq,
            nextSnapshotSeq
          })
          continue
        }
      }
      // Local wins the LWW rule: no ciphertext needed, but remember how far
      // the remote log was resolved so the next pass can skip it too. Keep
      // `pushedAt` untouched so the local edit still looks pending to push.
      if (
        !marker ||
        marker.appliedSeq !== nextAppliedSeq ||
        marker.snapshotSeq !== nextSnapshotSeq
      ) {
        await saveMarker(ctx.database, header.id, {
          pushedAt: marker?.pushedAt ?? 0,
          epoch: marker?.epoch ?? header.dek_epoch,
          appliedSeq: nextAppliedSeq,
          snapshotSeq: nextSnapshotSeq,
          ...(marker?.bodyDigest === undefined
            ? {}
            : { bodyDigest: marker.bodyDigest })
        })
      }
      continue
    }

    if (!ctx.keyring.has(header.dek_epoch)) {
      console.warn('[sharing] No key for document metadata epoch', header.dek_epoch)
      report?.unreadable.add(header.id)
      continue
    }

    const updateThreshold = local
      ? Math.max(marker?.appliedSeq ?? 0, snapshot?.sequence ?? 0)
      : (snapshot?.sequence ?? 0)
    const pendingUpdates =
      updatesByDocument.get(header.id)?.filter(
        (candidate) => candidate.server_seq > updateThreshold
      ) ?? []
    const needSnapshot =
      snapshot !== undefined &&
      (!local || snapshot.sequence > (marker?.snapshotSeq ?? 0))

    plans.push({
      header,
      local,
      marker,
      snapshot,
      effective,
      updateThreshold,
      needSnapshot,
      needBody: needSnapshot || pendingUpdates.length > 0,
      nextAppliedSeq,
      nextSnapshotSeq
    })
  }

  if (plans.length === 0 && openDocCatchUps.length === 0) return applied

  const metadataIds = plans.map((plan) => plan.header.id)
  const snapshotIds = [
    ...plans
      .filter((plan) => plan.needSnapshot)
      .map((plan) => plan.header.id),
    ...openDocCatchUps
      .filter((catchUp) => catchUp.needsSnapshot)
      .map((catchUp) => catchUp.header.id)
  ]
  const bodyPlans = plans.filter((plan) => plan.needBody)
  const backfillIds = [
    ...bodyPlans.map((plan) => plan.header.id),
    ...openDocCatchUps
      .filter((catchUp) => catchUp.updates.length > 0)
      .map((catchUp) => catchUp.header.id)
  ]
  const minUpdateThreshold = [
    ...bodyPlans.map((plan) => plan.updateThreshold),
    ...openDocCatchUps
      .filter((catchUp) => catchUp.updates.length > 0)
      .map((catchUp) => catchUp.threshold)
  ].reduce((min, threshold) => Math.min(min, threshold), Number.POSITIVE_INFINITY)

  const [metadataRows, snapshotRows, updateRows] = await Promise.all([
    metadataIds.length > 0
      ? fetchAllRows<RemoteDocumentRow>(
          documentHeaderQuery(
            ctx,
            'id, space_id, encrypted_metadata, dek_epoch, created_at, updated_at, deleted_at',
            metadataIds
          ),
          'document_pull_failed'
        )
      : Promise.resolve([]),
    snapshotIds.length > 0
      ? fetchAllRows<RemoteSnapshot>(
          () =>
            ctx.client
              .from('document_snapshots')
              .select(
                'document_id, encrypted_snapshot, sequence, dek_epoch, updated_at'
              )
              .eq('space_id', ctx.spaceId)
              .in('document_id', snapshotIds)
              .order('document_id'),
          'document_pull_failed'
        )
      : Promise.resolve([]),
    backfillIds.length > 0
      ? fetchAllRows<RemoteUpdate>(
          () => {
            let query = ctx.client
              .from('document_updates')
              .select(
                'document_id, server_seq, encrypted_update, dek_epoch, created_at'
              )
              .eq('space_id', ctx.spaceId)
              .in('document_id', backfillIds)
            if (minUpdateThreshold > 0) {
              query = query.gt('server_seq', minUpdateThreshold)
            }
            return query.order('document_id').order('server_seq')
          },
          'document_pull_failed'
        )
      : Promise.resolve([])
  ])

  const metadataById = new Map(
    metadataRows.map((row) => [row.id, row] as const)
  )
  const snapshotById = new Map(
    snapshotRows.map((row) => [row.document_id, row] as const)
  )
  const updatesById = new Map<string, RemoteUpdate[]>()
  for (const row of updateRows) {
    const list = updatesById.get(row.document_id) ?? []
    list.push(row)
    updatesById.set(row.document_id, list)
  }
  for (const list of updatesById.values()) {
    list.sort((a, b) => b.server_seq - a.server_seq)
  }

  for (const plan of plans) {
    const remote = plan.header
    const metadataRow = metadataById.get(remote.id)
    if (!metadataRow) continue

    const metadataDek = ctx.keyring.get(remote.dek_epoch)
    if (!metadataDek) continue

    let metadata: DocumentMetadataPayload
    try {
      metadata = await openDocumentContent<DocumentMetadataPayload>(
        metadataDek,
        metadataRow.encrypted_metadata,
        remote.id,
        remote.dek_epoch
      )
    } catch {
      console.warn('[sharing] Could not open document metadata', remote.id)
      continue
    }

    const snapshot = plan.needSnapshot
      ? snapshotById.get(remote.id)
      : undefined
    if (plan.needSnapshot && !snapshot) continue
    const newUpdates = (updatesById.get(remote.id) ?? []).filter(
      (update) => update.server_seq > plan.updateThreshold
    )

    let bodyUnreadable = false
    if (snapshot && !ctx.keyring.has(snapshot.dek_epoch)) {
      bodyUnreadable = true
      report?.unreadable.add(remote.id)
    }
    for (const update of newUpdates) {
      if (!ctx.keyring.has(update.dek_epoch)) {
        bodyUnreadable = true
        report?.unreadable.add(remote.id)
      }
    }

    // A Document open in an editor gets the remote CRDT updates now: the pass
    // is the transport until the Broadcast channel lands.
    const openDoc = getOpenDocument(remote.id)
    if (openDoc) {
      const blobs = await applyBlobsToDoc(
        ctx.keyring,
        remote.id,
        openDoc,
        snapshot,
        newUpdates
      )
      if (blobs.skipped > 0) {
        bodyUnreadable = true
        report?.unreadable.add(remote.id)
      }
    }

    // Documents are the write path. The newest projection is the Markdown the
    // closed editor left behind; with the CRDT on, every save appends a Yjs
    // update with no Markdown, so walk the new log entries newest-first and
    // take the first blob that is a projection.
    const projection = await findProjectionBlob(
      ctx.keyring,
      remote.id,
      snapshot,
      newUpdates,
      report
    )
    let body: DocumentBodyPayload = projection?.payload ?? {}
    const markerEpoch = projection?.epoch ?? snapshot?.dek_epoch ?? remote.dek_epoch
    if (!projection && !plan.local) {
      // Nothing to project yet: the Document is only a CRDT body, it
      // materialises when it is opened. Do not create an empty row instead.
      console.warn('[sharing] No projection yet for document', remote.id)
      continue
    }
    if (!projection && plan.local) {
      // The remote change is metadata only (or the body is still a CRDT log
      // with no projection). Never blank the Markdown this device already has.
      const stored = await ctx.database.document_bodies.get(remote.id)
      body = { content: stored?.body ?? '' }
    }

    const appliedDocument = documentFromRemote({
      id: remote.id,
      spaceId: remote.space_id,
      createdAt: metadata.createdAt ?? isoToMs(remote.created_at),
      updatedAt: plan.effective,
      deletedAt: remote.deleted_at ? isoToMs(remote.deleted_at) : null,
      syncedAt: plan.local?.syncedAt ?? null,
      metadata,
      body
    })
    await putDocument(ctx.database, appliedDocument)

    // Record what was applied so the pulled copy is never pushed back, and
    // advance the cursor only when the whole body was readable.
    await saveMarker(ctx.database, remote.id, {
      pushedAt: plan.effective,
      epoch: markerEpoch,
      appliedSeq: bodyUnreadable
        ? (plan.marker?.appliedSeq ?? 0)
        : plan.nextAppliedSeq,
      snapshotSeq: bodyUnreadable
        ? (plan.marker?.snapshotSeq ?? 0)
        : plan.nextSnapshotSeq
    })
    applied++
  }

  // The local row wins LWW, but an open editor still merges the remote CRDT
  // state into its Y.Doc: otherwise a concurrent edit made here would starve
  // the live document of every newer remote change in the log.
  for (const catchUp of openDocCatchUps) {
    const documentId = catchUp.header.id
    const openDoc = getOpenDocument(documentId)
    if (!openDoc) continue
    const snapshot = catchUp.needsSnapshot
      ? snapshotById.get(documentId)
      : undefined
    if (catchUp.needsSnapshot && !snapshot) continue
    const newUpdates = (updatesById.get(documentId) ?? []).filter(
      (candidate) => candidate.server_seq > catchUp.threshold
    )

    let bodyUnreadable = false
    if (snapshot && !ctx.keyring.has(snapshot.dek_epoch)) {
      bodyUnreadable = true
      report?.unreadable.add(documentId)
    }
    for (const update of newUpdates) {
      if (!ctx.keyring.has(update.dek_epoch)) {
        bodyUnreadable = true
        report?.unreadable.add(documentId)
      }
    }
    const blobs = await applyBlobsToDoc(
      ctx.keyring,
      documentId,
      openDoc,
      snapshot,
      newUpdates
    )
    if (blobs.skipped > 0) {
      bodyUnreadable = true
      report?.unreadable.add(documentId)
    }

    await saveMarker(ctx.database, documentId, {
      pushedAt: catchUp.marker?.pushedAt ?? 0,
      epoch: catchUp.marker?.epoch ?? catchUp.header.dek_epoch,
      appliedSeq: bodyUnreadable
        ? (catchUp.marker?.appliedSeq ?? 0)
        : catchUp.nextAppliedSeq,
      snapshotSeq: bodyUnreadable
        ? (catchUp.marker?.snapshotSeq ?? 0)
        : catchUp.nextSnapshotSeq,
      ...(catchUp.marker?.bodyDigest === undefined
        ? {}
        : { bodyDigest: catchUp.marker.bodyDigest })
    })
  }

  return applied
}

/**
 * One pass: take what the other members wrote first, then publish the local
 * rows that are still newer.
 *
 * The order is load-bearing. A device that has been offline carries an old copy
 * with no sync markers, so every row looks pending; pushing first would append
 * that old body as the newest update and every member would then read it.
 * Pulling first brings the local row (and its marker) up to date, which makes
 * the push a no-op. A clock that runs ahead still wins — that is the documented
 * last-writer-wins rule until the CRDT lands.
 */
export async function syncSpaceContent(
  ctx: SpaceContentContext
): Promise<SpaceContentResult> {
  const report: SpaceContentReport = { unreadable: new Set<string>() }
  const applied = await pullSpaceContent(ctx, report)
  const pushed = await pushSpaceContent(ctx)
  return { pushed, applied, unreadable: report.unreadable.size }
}
