import type Dexie from 'dexie'
import type { Context, Note, List, Label, Task, JournalEntry } from './content'
import type { DocumentBody, DocumentSummary, Label as V6Label, Space } from './v6'

export type SyncableContent = Note | Task | List | Context | Label | JournalEntry
export type TableKey = 'notes' | 'lists' | 'contexts' | 'tasks' | 'labels' | 'entries'

export type HookCallback = (table: TableKey, id: string) => void

export type Change = {
  id: string
  table: TableKey
  itemId: string
  timestamp: number
}

/** One v5 store copied verbatim before the v6 upgrade. */
export type V5BackupRow = {
  table: string
  rows: unknown[]
}

export type MinimindDB = Dexie & {
  notes: Dexie.Table<Note, string>
  lists: Dexie.Table<List, string>
  contexts: Dexie.Table<Context, string>
  labels: Dexie.Table<Label, string>
  tasks: Dexie.Table<Task, string>
  entries: Dexie.Table<JournalEntry, string>
  preferences: Dexie.Table<{ key: string; value: string }>
  changes: Dexie.Table<Change, number>

  // v6 tables. `space_labels` avoids colliding with the v5 `labels` store
  // until the v5 tables are retired.
  spaces: Dexie.Table<Space, string>
  documents: Dexie.Table<DocumentSummary, string>
  document_bodies: Dexie.Table<DocumentBody, string>
  space_labels: Dexie.Table<V6Label, string>
  v5_backup: Dexie.Table<V5BackupRow, string>
}

export type NoteDelta = {
  id: string
  noteId: string
  timestamp: number
  previousHash: string
  patch: string
  synced: boolean
  syncedAt: number | null
}

export type NoteSnapshot = {
  noteId: string
  timestamp: number
  content: string
  contentHash: string
  syncedAt: number
}
