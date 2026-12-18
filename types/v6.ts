/**
 * v6 domain model.
 *
 * The v5 entity types (Note, Task, List, JournalEntry, Reference) collapse into
 * a single `Document` (ADR-0001). `Space` and `Label` remain graph metadata
 * (ADR-0003). Structured metadata lives on the Document; YAML front-matter is
 * produced only when exporting to a `.md` file (ADR-0002).
 */

/** A Task always sits in one Board column; `idea` is the first one. */
export type TaskStatus = 'idea' | 'todo' | 'doing' | 'done'

/** Non-task Documents carry no status. */
export type DocumentStatus = TaskStatus | null

/** The collection a Document belongs to. Each built-in View shows one. */
export type DocumentType = 'document' | 'journal' | 'task'

export type Document = {
  id: string
  spaceId: string
  type: DocumentType
  /** The file name of the document (ADR-0002). */
  title: string
  /** The Markdown body. */
  body: string
  status: DocumentStatus
  /** Due date as epoch milliseconds. */
  due: number | null
  /** `true` is high priority; `false` is normal. Tasks only. */
  priority: boolean
  /** Manual ordering within a task view. */
  position: number | null
  favourite: boolean
  /** Referenced label ids (ADR-0003). */
  labels: string[]
  createdAt: number
  updatedAt: number
  deletedAt: number | null
  syncedAt: number | null
}

/** v5 table a Document was projected from; local only. */
export type DocumentSourceTable = 'notes' | 'tasks' | 'lists' | 'entries'

export type ProjectedDocument = Document & {
  sourceTable?: DocumentSourceTable
}

/**
 * A Document without its body, plus the bounded fragment a list card shows.
 *
 * `documents` stores these rows so the dashboard never reads the Markdown of
 * every Document; the body lives in `document_bodies` and is loaded by id when
 * the Document is opened.
 */
export type DocumentSummary = Omit<Document, 'body'> & {
  excerpt: string
  /** v5 table the Document was projected from; local only. */
  sourceTable?: DocumentSourceTable
}

/** The heavy half of a Document, read only when its content is needed. */
export type DocumentBody = {
  id: string
  body: string
}

export type Space = {
  id: string
  name: string
  color: string
  /**
   * Exactly one non-deleted Space per scope is the Default Space. It is created
   * on first run or account creation and cannot be deleted.
   */
  isDefault: boolean
  /** Legacy v5 ordering. v6 sorts Spaces alphabetically and ignores it. */
  position: number
  createdAt: number
  updatedAt: number
  deletedAt: number | null
  syncedAt: number | null
}

export type Label = {
  id: string
  spaceId: string
  name: string
  createdAt: number
  updatedAt: number
  deletedAt: number | null
  syncedAt: number | null
}

/** Written to `preferences` after the local v5 → v6 upgrade. */
export type V6MigrationSummary = {
  spaces: number
  documents: {
    notes: number
    tasks: number
    lists: number
    entries: number
    total: number
  }
  labels: number
  skippedReferences: number
  orphanDocuments: number
  orphanLabels: number
  completedAt: number
}
