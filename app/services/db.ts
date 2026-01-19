import Dexie from 'dexie'
import type { MinimindDB } from '../../types/database'

const DB_NAME = 'minimind'
export const db = new Dexie(DB_NAME) as MinimindDB

db.version(5).stores({
  notes: '++id, contextSlot, deletedAt, [contextSlot+deletedAt]',
  lists: '++id, contextSlot, deletedAt, [contextSlot+deletedAt]',
  contexts: '++id, slot, deletedAt',
  labels: '++id, contextSlot, deletedAt, [contextSlot+deletedAt]',
  tasks: '++id, contextSlot, deletedAt, [contextSlot+deletedAt]',
  preferences: '++key',
  changes: '++id, [table+itemId], timestamp'
})

await Promise.all([
  db.notes.count(),
  db.lists.count(),
  db.contexts.count(),
  db.labels.count(),
  db.tasks.count(),
  db.changes.count(),
  db.preferences.count()
])
