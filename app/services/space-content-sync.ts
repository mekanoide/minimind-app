import type { JournalEntry, List, ListItem, Note, Task } from '../../types/content'
import type { MinimindDB, TableKey } from '../../types/database'
import { appendDocumentUpdates, getSpaceEpoch, loadSpaceKeyring } from './sharing'
import type { SharingSupabaseClient } from './sharing'
import { openDocumentContent, sealDocumentContent } from '../utils/sharing-crypto'
import { notePreview } from '../utils/notes'
import { SHARED_CONTENT_TABLES } from '../utils/syncScope'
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
 * Content of a shared Space (ticket 08, step 3: "synced migration, one Space at
 * a time").
 *
 * The v5 tables stay the local source of truth — the pages are not on Documents
 * yet — so this service projects each row into the v6 server model: the
 * non-body fields seal into `documents.encrypted_metadata`, the content seals
 * into one `document_updates` row per save, and remote changes are applied back
 * into the v5 tables. When the views move to Documents the bridge disappears;
 * the server rows, the epoch AAD and the per-device sequence already match the
 * CRDT end state.
 *
 * Conflict rule until the CRDT lands: last writer wins per document, compared
 * on the wall-clock timestamp of the local row and the newest remote update.
 */

/** Sealed, non-body fields of a Document, plus the table it belongs to. */
export type DocumentMetadataPayload = {
  /** Which v5 table the document came from; absent means a note. */
  kind?: 'note' | 'task' | 'list' | 'entry'
  title?: string
  favourite?: boolean
  labels?: string[]
  /** Task fields. */
  completed?: boolean
  priority?: string | null
  dueDate?: number | null
  position?: number | null
  createdAt: number
  updatedAt: number
}

/** Sealed content of a Document: the body until the CRDT merges it. */
export type DocumentBodyPayload = {
  content?: string
  description?: string
  items?: ListItem[]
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

type ContentRow = Note | Task | List | JournalEntry

type ContentSpec = {
  kind: NonNullable<DocumentMetadataPayload['kind']>
  metadata: (row: ContentRow) => DocumentMetadataPayload
  body: (row: ContentRow) => DocumentBodyPayload
  apply: (input: {
    id: string
    contextId: string
    createdAt: number
    updatedAt: number
    deletedAt: number | null
    syncedAt: number | null
    metadata: DocumentMetadataPayload
    body: DocumentBodyPayload
  }) => ContentRow
}

const DOC_SYNC_PREFIX = 'doc_sync:'
const CLIENT_ID_KEY = 'doc_client_id'
const CLIENT_SEQ_PREFIX = 'doc_client_seq:'

type SyncMarker = {
  /** `updatedAt` last pushed (or applied): anything newer is pending. */
  pushedAt: number
  epoch: number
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

function listItems(value: unknown): ListItem[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return []
    const item = entry as Record<string, unknown>
    if (typeof item.id !== 'string') return []
    return [
      {
        id: item.id,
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

function priority(value: unknown): Task['priority'] {
  return value === 'low' || value === 'medium' || value === 'high' ? value : null
}

// ---------------------------------------------------------------------------
// Per-table payloads
// ---------------------------------------------------------------------------

const SPECS: Record<'note' | 'task' | 'list' | 'entry', ContentSpec> = {
  note: {
    kind: 'note',
    metadata: (row) => {
      const note = row as Note
      return {
        kind: 'note',
        title: note.title,
        favourite: note.favourite,
        labels: note.labels ?? [],
        createdAt: note.createdAt,
        updatedAt: note.updatedAt
      }
    },
    body: (row) => ({ content: (row as Note).content }),
    apply: ({ metadata, body, ...base }) => ({
      ...base,
      title: text(metadata.title),
      content: text(body.content),
      preview: notePreview(text(body.content)),
      favourite: bool(metadata.favourite),
      labels: stringArray(metadata.labels)
    })
  },
  task: {
    kind: 'task',
    metadata: (row) => {
      const task = row as Task
      return {
        kind: 'task',
        title: task.title,
        completed: task.completed,
        priority: task.priority ?? null,
        dueDate: task.dueDate ?? null,
        position: task.position,
        labels: task.labels ?? [],
        createdAt: task.createdAt,
        updatedAt: task.updatedAt
      }
    },
    body: (row) => ({ description: (row as Task).description }),
    apply: ({ metadata, body, ...base }) => ({
      ...base,
      title: text(metadata.title),
      description: text(body.description),
      completed: bool(metadata.completed),
      priority: priority(metadata.priority),
      dueDate: numberOrNull(metadata.dueDate),
      position: numberOrNull(metadata.position) ?? 0,
      labels: stringArray(metadata.labels)
    })
  },
  list: {
    kind: 'list',
    metadata: (row) => {
      const list = row as List
      return {
        kind: 'list',
        title: list.title,
        favourite: list.favourite,
        labels: list.labels ?? [],
        createdAt: list.createdAt,
        updatedAt: list.updatedAt
      }
    },
    body: (row) => {
      const list = row as List
      return { items: list.items, content: list.preview }
    },
    apply: ({ metadata, body, ...base }) => {
      const items = listItems(body.items)
      return {
        ...base,
        title: text(metadata.title),
        items,
        preview: text(body.content),
        favourite: bool(metadata.favourite),
        labels: stringArray(metadata.labels)
      }
    }
  },
  entry: {
    kind: 'entry',
    metadata: (row) => ({
      kind: 'entry',
      createdAt: row.createdAt,
      updatedAt: row.updatedAt
    }),
    body: (row) => ({ content: (row as JournalEntry).content }),
    apply: ({ body, ...base }) => ({ ...base, content: text(body.content) })
  }
}

/** Which table a remote document belongs to; old documents are notes. */
function specFor(metadata: DocumentMetadataPayload): ContentSpec {
  return SPECS[metadata.kind ?? 'note'] ?? SPECS.note
}

function tableFor(kind: NonNullable<DocumentMetadataPayload['kind']>): TableKey {
  const table = {
    note: 'notes',
    task: 'tasks',
    list: 'lists',
    entry: 'entries'
  } as const
  return table[kind]
}

function specForTable(table: TableKey): ContentSpec | null {
  switch (table) {
    case 'notes':
      return SPECS.note
    case 'tasks':
      return SPECS.task
    case 'lists':
      return SPECS.list
    case 'entries':
      return SPECS.entry
    default:
      return null
  }
}

// ---------------------------------------------------------------------------
// Local state
// ---------------------------------------------------------------------------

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

export function isoToMs(value: unknown): number {
  if (typeof value !== 'string') return 0
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? 0 : parsed
}

export function msToIso(value: number): string {
  return new Date(value).toISOString()
}

/** Local rows of the Space, including the softly deleted ones: a delete spreads. */
async function spaceRows(
  database: MinimindDB,
  table: TableKey,
  spaceId: string
): Promise<ContentRow[]> {
  return (database[table] as unknown as {
    where: (index: string) => {
      equals: (value: string) => { toArray: () => Promise<ContentRow[]> }
    }
  })
    .where('contextId')
    .equals(spaceId)
    .toArray()
}

/**
 * True when this device has a change the server has not seen: a new row, an
 * edit, a delete or a restore.
 */
async function isPending(
  database: MinimindDB,
  row: ContentRow
): Promise<boolean> {
  const marker = await loadMarker(database, row.id)
  return marker === null || row.updatedAt > marker.pushedAt
}

/**
 * Publishes one row: the metadata document (always) and the body projection
 * (unless the row is deleted), then records what the server now has.
 */
async function pushDocumentRow(
  ctx: SpaceContentContext,
  spec: ContentSpec,
  row: ContentRow,
  dek: CryptoKey,
  deviceId: string
): Promise<void> {
  const metadata = await sealDocumentContent(
    dek,
    spec.metadata(row),
    row.id,
    ctx.epoch
  )
  const write = await ctx.client.from('documents').upsert(
    {
      id: row.id,
      space_id: ctx.spaceId,
      encrypted_metadata: metadata,
      dek_epoch: ctx.epoch,
      created_at: msToIso(row.createdAt),
      updated_at: msToIso(row.updatedAt),
      deleted_at: row.deletedAt === null ? null : msToIso(row.deletedAt)
    },
    { onConflict: 'id' }
  )
  if (write.error) throw new Error(write.error.message ?? 'document_upsert')

  // A deleted row needs no body: the row's deleted_at is the signal.
  if (row.deletedAt === null) {
    const body = await sealDocumentContent(
      dek,
      spec.body(row),
      row.id,
      ctx.epoch
    )
    await appendDocumentUpdates(ctx.client, {
      documentId: row.id,
      updates: [
        {
          client_id: deviceId,
          client_seq: await nextClientSeq(ctx.database, row.id),
          dek_epoch: ctx.epoch,
          encrypted_update: body
        }
      ]
    })
  }

  await saveMarker(ctx.database, row.id, {
    pushedAt: row.updatedAt,
    epoch: ctx.epoch
  })
}

/** Publishes one row by id, whatever its pending state (used before a CRDT append). */
export async function pushDocumentById(
  ctx: SpaceContentContext,
  table: TableKey,
  id: string
): Promise<boolean> {
  const dek = ctx.keyring.get(ctx.epoch)
  const spec = specForTable(table)
  if (!dek || !spec) return false
  const row = (await ctx.database[table].get(id)) as ContentRow | undefined
  if (!row) return false
  await pushDocumentRow(ctx, spec, row, dek, await clientId(ctx.database))
  return true
}

/**
 * Appends one Yjs update for a document, and reports the server sequence it got
 * so the editor can compact the log behind it. The `documents` row must exist,
 * so a first edit that races the bridge's own push retries once after
 * publishing it. `null` means there is no key for the current epoch.
 */
export async function appendCrdtUpdate(
  ctx: SpaceContentContext,
  documentId: string,
  payload: CrdtPayload,
  table: TableKey = 'notes'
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
  const sequenceOf = (
    rows: Array<{ server_seq: number }>
  ): number => {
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
    await pushDocumentById(ctx, table, documentId)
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
 * Pushes every local row of the Space that changed since the last push: the
 * metadata row (always) and one body update (unless the row is deleted).
 */
export async function pushSpaceContent(
  ctx: SpaceContentContext
): Promise<number> {
  const dek = ctx.keyring.get(ctx.epoch)
  if (!dek) return 0

  const deviceId = await clientId(ctx.database)
  let pushed = 0

  for (const table of SHARED_CONTENT_TABLES) {
    const spec = specForTable(table)
    if (!spec) continue

    const rows = await spaceRows(ctx.database, table, ctx.spaceId)
    for (const row of rows) {
      if (!(await isPending(ctx.database, row))) continue
      await pushDocumentRow(ctx, spec, row, dek, deviceId)
      pushed++
    }
  }

  return pushed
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
 * Applies the Space's remote documents that are newer than the local row.
 * A row with unsent local edits is left alone: the wall clock decides, and
 * equal timestamps keep the local copy.
 */
export async function pullSpaceContent(
  ctx: SpaceContentContext,
  report?: SpaceContentReport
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

  // Every update per document, newest first: the projection lookup walks them.
  const updatesByDocument = new Map<string, RemoteUpdate[]>()
  for (const update of updates) {
    const list = updatesByDocument.get(update.document_id) ?? []
    list.push(update)
    updatesByDocument.set(update.document_id, list)
  }
  for (const list of updatesByDocument.values()) {
    list.sort((a, b) => b.server_seq - a.server_seq)
  }
  const latestUpdate = new Map<string, RemoteUpdate>()
  for (const [documentId, list] of updatesByDocument) {
    const newest = list[0]
    if (newest) latestUpdate.set(documentId, newest)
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

    const metadataDek = ctx.keyring.get(remote.dek_epoch)
    if (!metadataDek) {
      console.warn('[sharing] No key for document metadata epoch', remote.dek_epoch)
      report?.unreadable.add(remote.id)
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

    const spec = specFor(metadata)
    const table = tableFor(spec.kind)
    const local = (await ctx.database[table].get(remote.id)) as
      | ContentRow
      | undefined
    if (local && effective <= local.updatedAt) continue

    // A note open in an editor gets the remote CRDT updates now: the pass is
    // the transport until the Broadcast channel lands.
    const openDoc = getOpenDocument(remote.id)
    if (openDoc) {
      const blobs = await applyBlobsToDoc(
        ctx.keyring,
        remote.id,
        openDoc,
        snapshot,
        updatesByDocument.get(remote.id) ?? []
      )
      if (blobs.skipped > 0) report?.unreadable.add(remote.id)
    }

    // The v5 row is a projection of the body. With the CRDT on, every save
    // appends a Yjs update too, and those carry no Markdown: walk the log
    // newest-first and take the first blob that is a projection.
    const projection = await findProjectionBlob(
      ctx.keyring,
      remote.id,
      snapshot,
      updatesByDocument.get(remote.id) ?? [],
      report
    )
    const body: DocumentBodyPayload = projection?.payload ?? {}
    const markerEpoch = projection?.epoch ?? remote.dek_epoch
    if (!projection && !local) {
      // Nothing to project yet: the note is only a CRDT body, it materialises
      // when it is opened. Do not create an empty row in its place.
      console.warn('[sharing] No projection yet for document', remote.id)
      continue
    }

    const applied_row = spec.apply({
      id: remote.id,
      contextId: remote.space_id,
      createdAt: metadata.createdAt ?? isoToMs(remote.created_at),
      updatedAt: effective,
      deletedAt: remote.deleted_at ? isoToMs(remote.deleted_at) : null,
      syncedAt: local?.syncedAt ?? null,
      metadata,
      body
    })
    await (ctx.database[table] as unknown as {
      put: (row: ContentRow) => Promise<unknown>
    }).put(applied_row)

    // Record what was applied so the pulled copy is never pushed back.
    await saveMarker(ctx.database, remote.id, {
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
