import type { MinimindDB } from '../../types/database'
import type { JournalEntry, List, Note, Task } from '../../types/content'
import type {
  Document,
  DocumentSourceTable,
  ProjectedDocument
} from '../../types/v6'
import {
  deleteDocument,
  putDocument,
  putDocuments
} from './document-records'
import {
  entryToDocument,
  listToDocument,
  noteToDocument,
  taskToDocument
} from '../utils/migration'
import { toDocumentBody, toDocumentSummary } from '../utils/document-records'

/**
 * Transitional projection from the v5 content tables to the local `documents`
 * table (ticket 08, phase 0).
 *
 * The running app still writes the v5 entities; the Views need a Document model
 * that is not the one-shot snapshot produced by the Dexie upgrade. This module
 * keeps `documents` in step while the v5 pages remain the source of truth. Once
 * Documents become authoritative (phase 3), the projection is removed.
 */

export const PROJECTED_TABLES = ['notes', 'tasks', 'lists', 'entries'] as const
export type ProjectedTable = DocumentSourceTable

export type { ProjectedDocument } from '../../types/v6'

/** Forces a rebuild when the transform changes. */
export const DOCUMENTS_MIRROR_VERSION = 2
const MIRROR_VERSION_KEY = 'v6_documents_mirror_version'
const BACKFILL_VERSION_KEY = 'v6_documents_backfill_version'

/** Maps one v5 row to its Document. Pure: no I/O. */
export function toDocument(table: ProjectedTable, row: Note | Task | List | JournalEntry): Document {
  switch (table) {
    case 'notes':
      return noteToDocument(row as Note)
    case 'tasks':
      return taskToDocument(row as Task)
    case 'lists':
      return listToDocument(row as List)
    case 'entries':
      return entryToDocument(row as JournalEntry)
  }
}

/**
 * Reads one v5 row and writes its Document. A missing row removes the Document
 * (a v5 hard delete), while a soft delete is copied as `deletedAt`.
 */
export async function projectDocument(
  database: MinimindDB,
  table: ProjectedTable,
  id: string
): Promise<Document | null> {
  const row = await database.table<Note | Task | List | JournalEntry, string>(table).get(id)
  if (!row) {
    await deleteDocument(database, id)
    return null
  }

  const document: ProjectedDocument = {
    ...toDocument(table, row),
    sourceTable: table
  }
  await putDocument(database, document)
  return document
}

/**
 * Rebuilds every Document from the v5 tables. Used at DB open/activation and
 * after the transform version changes; the hooks keep it in step afterwards.
 *
 * Only Documents whose Space has a local Context are considered for removal:
 * a Space that exists only server-side has no v5 rows yet and must not be
 * wiped from the local table.
 */
export async function rebuildDocuments(database: MinimindDB): Promise<number> {
  const documents: ProjectedDocument[] = []
  for (const table of PROJECTED_TABLES) {
    const rows = await database
      .table<Note | Task | List | JournalEntry, string>(table)
      .toArray()
    for (const row of rows) {
      documents.push({ ...toDocument(table, row), sourceTable: table })
    }
  }

  await database.transaction(
    'rw',
    database.documents,
    database.document_bodies,
    database.contexts,
    database.preferences,
    async () => {
      if (documents.length > 0) {
        await database.documents.bulkPut(documents.map(toDocumentSummary))
        await database.document_bodies.bulkPut(documents.map(toDocumentBody))
      }

      const localSpaceIds = new Set(
        (await database.contexts.toArray()).map((context) => context.id)
      )
      if (localSpaceIds.size > 0) {
        const projectedIds = new Set(documents.map((document) => document.id))
        /* Only projected Documents can be orphans: a Document with no
           `sourceTable` was created after the cutover and has no v5 row to
           compare against. Deleting it here would erase user content. */
        const orphans = (await database.documents.toArray())
          .filter(
            (document) =>
              document.sourceTable !== undefined &&
              localSpaceIds.has(document.spaceId) &&
              !projectedIds.has(document.id)
          )
          .map((document) => document.id)
        if (orphans.length > 0) {
          await database.documents.bulkDelete(orphans)
          await database.document_bodies.bulkDelete(orphans)
        }
      }

      await database.preferences.put({
        key: MIRROR_VERSION_KEY,
        value: String(DOCUMENTS_MIRROR_VERSION)
      })
    }
  )

  return documents.length
}

/**
 * Runs `rebuildDocuments` when the marker is missing or stale. Normal opens can
 * skip the full scan; an explicit rebuild is used after a transform change.
 */
export async function ensureDocumentsMirror(database: MinimindDB): Promise<number> {
  const marker = await database.preferences.get(MIRROR_VERSION_KEY)
  if (marker?.value === String(DOCUMENTS_MIRROR_VERSION)) return 0
  return rebuildDocuments(database)
}

/**
 * Fills the Documents a pre-cutover build never projected.
 *
 * Add-only: an existing Document may carry edits made through the Documents
 * store, so a v5 row must never overwrite it, and nothing is deleted. The
 * marker skips the scan once it ran; bumping `DOCUMENTS_MIRROR_VERSION` forces
 * one more pass for the rows a transform change would have missed.
 */
export async function backfillDocuments(database: MinimindDB): Promise<number> {
  const marker = await database.preferences.get(BACKFILL_VERSION_KEY)
  if (marker?.value === String(DOCUMENTS_MIRROR_VERSION)) return 0

  const projected: ProjectedDocument[] = []
  for (const table of PROJECTED_TABLES) {
    const rows = await database
      .table<Note | Task | List | JournalEntry, string>(table)
      .toArray()
    for (const row of rows) {
      projected.push({ ...toDocument(table, row), sourceTable: table })
    }
  }

  const existing = await database.documents.bulkGet(
    projected.map((document) => document.id)
  )
  const missing = projected.filter((_, index) => existing[index] === undefined)
  if (missing.length > 0) {
    await putDocuments(database, missing)
  }

  await database.preferences.put({
    key: BACKFILL_VERSION_KEY,
    value: String(DOCUMENTS_MIRROR_VERSION)
  })
  return missing.length
}

type HookTransaction = { on: (event: 'complete', listener: () => void) => void }

function idOf(primKey: unknown, obj: unknown): string {
  if (obj && typeof obj === 'object' && 'id' in obj) {
    return String((obj as { id: unknown }).id)
  }
  return String(primKey)
}

function projectSafely(
  database: MinimindDB,
  table: ProjectedTable,
  id: string
): void {
  void projectDocument(database, table, id).catch((error) => {
    console.warn(`[documents] projection failed for ${table}/${id}:`, error)
  })
}

function deleteSafely(database: MinimindDB, id: string): void {
  void deleteDocument(database, id).catch((error) => {
    console.warn(`[documents] projection delete failed for ${id}:`, error)
  })
}

/**
 * Installs Dexie hooks so every v5 create/update/delete reaches the Document
 * mirror. Bulk writes fire the hooks per row. Projection runs after the write
 * transaction commits, so the row it reads is the committed one.
 *
 * Not installed after the local-only cutover: Documents are the write path, so
 * a legacy-page write must not overwrite them. The function stays for the
 * rollback tooling and its tests.
 */
export function installDocumentProjectionHooks(database: MinimindDB): void {
  for (const table of PROJECTED_TABLES) {
    const dexieTable = database.table(table)

    dexieTable.hook('creating', (_primKey, obj, transaction: HookTransaction) => {
      const id = idOf(_primKey, obj)
      transaction.on('complete', () => projectSafely(database, table, id))
    })

    dexieTable.hook('updating', (_mods, primKey, obj, transaction: HookTransaction) => {
      const id = idOf(primKey, obj)
      transaction.on('complete', () => projectSafely(database, table, id))
    })

    dexieTable.hook('deleting', (primKey, obj, transaction: HookTransaction) => {
      const id = idOf(primKey, obj)
      transaction.on('complete', () => deleteSafely(database, id))
    })
  }
}
