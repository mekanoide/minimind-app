import type { MinimindDB } from '../../types/database'
import type { JournalEntry, List, Note, Task } from '../../types/content'
import type { Document } from '../../types/v6'
import {
  entryToDocument,
  listToDocument,
  noteToDocument,
  taskToDocument
} from '../utils/migration'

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
export type ProjectedTable = (typeof PROJECTED_TABLES)[number]

/**
 * A Document plus the v5 table it was projected from. `sourceTable` is local
 * only: it lets the temporary dashboard open the right editor and is dropped
 * when Documents become authoritative.
 */
export type ProjectedDocument = Document & { sourceTable: ProjectedTable }

/** Forces a rebuild when the transform changes. */
export const DOCUMENTS_MIRROR_VERSION = 2
const MIRROR_VERSION_KEY = 'v6_documents_mirror_version'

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
    await database.documents.delete(id)
    return null
  }

  const document: ProjectedDocument = {
    ...toDocument(table, row),
    sourceTable: table
  }
  await database.documents.put(document)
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
    database.contexts,
    database.preferences,
    async () => {
      if (documents.length > 0) {
        await database.documents.bulkPut(documents)
      }

      const localSpaceIds = new Set(
        (await database.contexts.toArray()).map((context) => context.id)
      )
      if (localSpaceIds.size > 0) {
        const projectedIds = new Set(documents.map((document) => document.id))
        const orphans = (await database.documents.toArray())
          .filter(
            (document) =>
              localSpaceIds.has(document.spaceId) && !projectedIds.has(document.id)
          )
          .map((document) => document.id)
        if (orphans.length > 0) {
          await database.documents.bulkDelete(orphans)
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
  void database.documents.delete(id).catch((error) => {
    console.warn(`[documents] projection delete failed for ${id}:`, error)
  })
}

/**
 * Installs Dexie hooks so every v5 create/update/delete reaches the Document
 * mirror. Bulk writes fire the hooks per row. Projection runs after the write
 * transaction commits, so the row it reads is the committed one.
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
