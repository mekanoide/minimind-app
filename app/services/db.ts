import Dexie from 'dexie'
import type { MinimindDB } from '../../types/database'

const DB_NAME = 'minimind'
export const db = new Dexie(DB_NAME) as MinimindDB

db.version(7).stores({
  notes: '++id, contextSlot, deletedAt, syncedAt, [contextSlot+deletedAt]',
  lists: '++id, contextSlot, deletedAt, syncedAt, [contextSlot+deletedAt]',
  contexts: '++id, slot, deletedAt, syncedAt',
  labels: '++id, contextSlot, deletedAt, syncedAt, [contextSlot+deletedAt]',
  tasks: '++id, contextSlot, deletedAt, syncedAt, [contextSlot+deletedAt]',
  references: '++id, name, deletedAt, syncedAt',
  preferences: '++key',
  changes: '++id, [table+itemId], timestamp'
})

await Promise.all([
  db.notes.count(),
  db.lists.count(),
  db.contexts.count(),
  db.labels.count(),
  db.tasks.count(),
  db.references.count(),
  db.changes.count(),
  db.preferences.count()
])
