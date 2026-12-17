import type { MinimindDB } from '../../types/database'
import type { JournalEntry, List, Note, Task } from '../../types/content'
import type { Document, DocumentSourceTable, ProjectedDocument } from '../../types/v6'
import { putDocuments } from './document-records'
import {
  entryToDocument,
  listToDocument,
  noteToDocument,
  taskToDocument
} from '../utils/migration'

/**
 * One-way migration helper from the frozen v5 content tables to the local
 * `documents` table. Runs once on database open/activation; the running app
 * writes Documents directly and never calls back into v5.
 */

const PROJECTED_TABLES = ['notes', 'tasks', 'lists', 'entries'] as const
type ProjectedTable = DocumentSourceTable

export type { ProjectedDocument } from '../../types/v6'

/** Bumping this forces one more add-only backfill for rows the transform missed. */
export const DOCUMENTS_MIRROR_VERSION = 2
const BACKFILL_VERSION_KEY = 'v6_documents_backfill_version'

/** Maps one v5 row to its Document. Pure: no I/O. */
function toDocument(
  table: ProjectedTable,
  row: Note | Task | List | JournalEntry
): Document {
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
