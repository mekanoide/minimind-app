import type Dexie from 'dexie'
import type { Context, Note, List, Label, Task } from './types/content'

export type SyncableEntity = Note | Task | List | Context | Label
export type TableKey = 'notes' | 'lists' | 'contexts' | 'tasks' | 'labels'

export type MinimindDB = Dexie & {
  notes: Dexie.Table<Note, string>
  lists: Dexie.Table<List, string>
  contexts: Dexie.Table<Context, string>
  labels: Dexie.Table<Label, string>
  tasks: Dexie.Table<Task, string>
  preferences: Dexie.Table<{ key: string; value: string }>
}
