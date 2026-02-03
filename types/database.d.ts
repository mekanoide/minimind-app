import type Dexie from 'dexie'
import type {
  Context,
  Note,
  List,
  Label,
  Task,
  Reference
} from './types/content'

export type SyncableContent = Note | Task | List | Context | Reference | Label
export type TableKey =
  | 'notes'
  | 'lists'
  | 'contexts'
  | 'tasks'
  | 'labels'
  | 'references'

export type HookCallback = (table: TableKey, id: string) => void

export type Change = {
  id: string
  table: TableKey
  itemId: string
  timestamp: number
}

export type MinimindDB = Dexie & {
  notes: Dexie.Table<Note, string>
  lists: Dexie.Table<List, string>
  contexts: Dexie.Table<Context, string>
  labels: Dexie.Table<Label, string>
  tasks: Dexie.Table<Task, string>
  references: Dexie.Table<Reference, string>
  preferences: Dexie.Table<{ key: string; value: string }>
  changes: Dexie.Table<Change, number>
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
