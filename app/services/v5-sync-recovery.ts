import type {
  Context,
  JournalEntry,
  Label as V5Label,
  List,
  ListItem,
  Note,
  Priority,
  Task
} from '../../types/content'
import type { Document, Label, Space } from '../../types/v6'
import type { MinimindDB } from '../../types/database'
import { putDocument } from './document-records'
import type { SharingSupabaseClient } from './sharing'
import {
  contextToSpace,
  entryToDocument,
  labelToLabel,
  listToDocument,
  noteToDocument,
  pickDefaultContext,
  taskToDocument
} from '../utils/migration'

/**
 * Ticket 08 phase 2 — recover the v5 rows only the server holds.
 *
 * The local Dexie upgrade transforms the device's own v5 tables. A device that
 * had not pulled a row created elsewhere still needs it, so this pass reads the
 * v5 server tables once (decrypting `encrypted_data` with the account key),
 * merges them into the v6 local tables and then lets the Space content channel
 * publish them per Space.
 *
 * Merge rule: the local copy always wins. An existing Document/Space/Label is
 * never overwritten, so a second run converges and a newer local edit is not
 * replaced by an older server row. Nothing is dropped: a soft-deleted v5 row
 * becomes a soft-deleted Document.
 */

/** Written to `preferences` after a successful pass; a rerun is a no-op. */
export const V5_RECOVERY_MARKER = 'v6_synced_recovery'

export type V5RecoveryContext = {
  client: SharingSupabaseClient
  database: MinimindDB
  /** Decrypts a v5 `encrypted_data` payload with the account or legacy key. */
  decrypt: (sealed: string) => Promise<Record<string, unknown>>
  /** Ignore the marker and run again (tests, manual recovery). */
  force?: boolean
}

export type V5RecoveryResult = {
  /** False when the marker says the pass already ran. */
  ran: boolean
  spaces: number
  documents: number
  labels: number
  /** Rows skipped because their Space or parent is unknown. */
  skipped: number
}

type RemoteRow = Record<string, unknown>
type TableName =
  | 'contexts'
  | 'notes'
  | 'tasks'
  | 'lists'
  | 'labels'
  | 'entries'

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

/** ISO timestamp or epoch milliseconds → epoch milliseconds (null when absent). */
function ms(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.length > 0) {
    const parsed = Date.parse(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function priority(value: unknown): Priority {
  return value === 'low' || value === 'medium' || value === 'high' ? value : null
}

function listItems(value: unknown): ListItem[] {
  let parsed: unknown = value
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value)
    } catch {
      return []
    }
  }
  if (!Array.isArray(parsed)) return []

  return parsed.flatMap((entry, index) => {
    if (!entry || typeof entry !== 'object') return []
    const item = entry as Record<string, unknown>
    return [
      {
        id: text(item.id) || `${index}`,
        title: text(item.title),
        description: text(item.description) || undefined,
        checked: item.checked === true,
        position: numberOr(item.position, index),
        url: text(item.url) || undefined
      }
    ]
  })
}

/** Remote columns plus the decrypted `encrypted_data` fields. */
async function openRow(
  row: RemoteRow,
  decrypt: V5RecoveryContext['decrypt']
): Promise<RemoteRow> {
  if (typeof row.encrypted_data !== 'string') return row
  const secrets = await decrypt(row.encrypted_data)
  return { ...row, ...secrets }
}

async function fetchRows(
  client: SharingSupabaseClient,
  table: TableName
): Promise<RemoteRow[]> {
  const result = (await client.from(table).select('*')) as {
    data: RemoteRow[] | null
    error: { message?: string } | null
  }
  if (result.error) {
    throw new Error(
      `v5_recovery_fetch_failed:${table}:${result.error.message ?? 'unknown'}`
    )
  }
  return result.data ?? []
}

function contextFrom(row: RemoteRow): Context {
  const createdAt = ms(row.created_at) ?? Date.now()
  return {
    id: text(row.id),
    name: text(row.name),
    color: text(row.color) || 'blue',
    position: numberOr(row.position, 0),
    createdAt,
    updatedAt: ms(row.updated_at) ?? createdAt,
    deletedAt: ms(row.deleted_at),
    syncedAt: ms(row.synced_at)
  }
}

function noteFrom(row: RemoteRow): Note {
  const createdAt = ms(row.created_at) ?? Date.now()
  return {
    id: text(row.id),
    contextId: text(row.context_id),
    title: text(row.title),
    content: text(row.content),
    preview: text(row.preview),
    favourite: row.favourite === true,
    labels: [],
    createdAt,
    updatedAt: ms(row.updated_at) ?? createdAt,
    deletedAt: ms(row.deleted_at),
    syncedAt: ms(row.synced_at)
  }
}

function taskFrom(row: RemoteRow): Task {
  const createdAt = ms(row.created_at) ?? Date.now()
  return {
    id: text(row.id),
    contextId: text(row.context_id),
    title: text(row.title),
    description: text(row.description),
    completed: row.completed === true,
    priority: priority(row.priority),
    dueDate: ms(row.due_date) ?? undefined,
    position: numberOr(row.position, 0),
    labels: [],
    createdAt,
    updatedAt: ms(row.updated_at) ?? createdAt,
    deletedAt: ms(row.deleted_at),
    syncedAt: ms(row.synced_at)
  }
}

function listFrom(row: RemoteRow): List {
  const createdAt = ms(row.created_at) ?? Date.now()
  return {
    id: text(row.id),
    contextId: text(row.context_id),
    title: text(row.title),
    items: listItems(row.items),
    preview: text(row.preview),
    favourite: row.favourite === true,
    labels: [],
    createdAt,
    updatedAt: ms(row.updated_at) ?? createdAt,
    deletedAt: ms(row.deleted_at),
    syncedAt: ms(row.synced_at)
  }
}

function entryFrom(row: RemoteRow): JournalEntry {
  const createdAt = ms(row.created_at) ?? Date.now()
  return {
    id: text(row.id),
    contextId: text(row.context_id),
    content: text(row.content),
    createdAt,
    updatedAt: ms(row.updated_at) ?? createdAt,
    deletedAt: ms(row.deleted_at),
    syncedAt: ms(row.synced_at)
  }
}

function labelFrom(row: RemoteRow): V5Label {
  const createdAt = ms(row.created_at) ?? Date.now()
  return {
    id: text(row.id),
    contextId: text(row.context_id),
    name: text(row.name),
    createdAt,
    updatedAt: ms(row.updated_at) ?? createdAt,
    deletedAt: ms(row.deleted_at),
    syncedAt: ms(row.synced_at)
  }
}

async function hasRecovered(database: MinimindDB): Promise<boolean> {
  return (await database.preferences.get(V5_RECOVERY_MARKER)) !== undefined
}

async function insertSpace(database: MinimindDB, space: Space): Promise<boolean> {
  if (await database.spaces.get(space.id)) return false
  await database.spaces.put(space)
  return true
}

async function insertLabel(database: MinimindDB, label: Label): Promise<boolean> {
  if (await database.space_labels.get(label.id)) return false
  await database.space_labels.put(label)
  return true
}

/**
 * Fetches and merges the v5 server tables once. Throws when a table cannot be
 * read, so the caller can retry on the next launch; the marker is written only
 * after the whole pass succeeds.
 */
export async function recoverV5SyncedContent(
  ctx: V5RecoveryContext
): Promise<V5RecoveryResult> {
  const skippedResult: V5RecoveryResult = {
    ran: false,
    spaces: 0,
    documents: 0,
    labels: 0,
    skipped: 0
  }
  if (!ctx.force && (await hasRecovered(ctx.database))) return skippedResult

  const rows = new Map<TableName, RemoteRow[]>()
  for (const table of [
    'contexts',
    'notes',
    'tasks',
    'lists',
    'labels',
    'entries'
  ] as const) {
    rows.set(
      table,
      await Promise.all(
        (await fetchRows(ctx.client, table)).map((row) =>
          openRow(row, ctx.decrypt)
        )
      )
    )
  }

  const result: V5RecoveryResult = {
    ran: true,
    spaces: 0,
    documents: 0,
    labels: 0,
    skipped: 0
  }

  const contexts = (rows.get('contexts') ?? [])
    .map(contextFrom)
    .filter((context) => context.id.length > 0)

  const localSpaces = await ctx.database.spaces.toArray()
  const hasDefault = localSpaces.some(
    (space) => space.isDefault && space.deletedAt === null
  )
  const defaultContext = hasDefault ? null : pickDefaultContext(contexts)

  for (const context of contexts) {
    const space = contextToSpace(context, context.id === defaultContext?.id)
    if (await insertSpace(ctx.database, space)) result.spaces++
  }

  // A Document whose Space the server did not return would be an orphan; the
  // row is left for a later pass instead of creating an invisible Document.
  const knownSpace = async (spaceId: string): Promise<boolean> =>
    (await ctx.database.spaces.get(spaceId)) !== undefined

  const insertDocument = async (document: Document): Promise<void> => {
    if (!(await knownSpace(document.spaceId))) {
      result.skipped++
      return
    }
    if (await ctx.database.documents.get(document.id)) return
    await putDocument(ctx.database, document)
    result.documents++
  }

  for (const note of (rows.get('notes') ?? []).map(noteFrom)) {
    if (!note.id) continue
    await insertDocument(noteToDocument(note))
  }
  for (const task of (rows.get('tasks') ?? []).map(taskFrom)) {
    if (!task.id) continue
    await insertDocument(taskToDocument(task))
  }
  for (const list of (rows.get('lists') ?? []).map(listFrom)) {
    if (!list.id) continue
    await insertDocument(listToDocument(list))
  }
  for (const entry of (rows.get('entries') ?? []).map(entryFrom)) {
    if (!entry.id) continue
    await insertDocument(entryToDocument(entry))
  }

  for (const label of (rows.get('labels') ?? []).map(labelFrom)) {
    if (!label.id || !(await knownSpace(label.contextId))) {
      if (label.id) result.skipped++
      continue
    }
    if (await insertLabel(ctx.database, labelToLabel(label))) result.labels++
  }

  await ctx.database.preferences.put({
    key: V5_RECOVERY_MARKER,
    value: JSON.stringify({
      spaces: result.spaces,
      documents: result.documents,
      labels: result.labels,
      at: Date.now()
    })
  })

  return result
}
