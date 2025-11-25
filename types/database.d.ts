import type Dexie from 'dexie'
import type { Context } from '@@/types/content'
import type { Link } from '@@/types/link'
import type { Note } from '@@/types/content'
import type { List } from '@@/types/content'
import type { Label } from '@@/types/content'
import type { Task } from '@@/types/content'

export type TableKey = 'notes' | 'lists' | 'contexts' | 'tasks' | 'labels'

export type Entity = Note | List | Task | Link | Context | Label

export type MinimindDB = Dexie & {
  notes: Dexie.Table<Note, string>
  lists: Dexie.Table<List, string>
  contexts: Dexie.Table<Context, string>
  labels: Dexie.Table<Label, string>
  tasks: Dexie.Table<Task, string>
  preferences: Dexie.Table<{ key: string; value: string }>
}
