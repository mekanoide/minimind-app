import Dexie from 'dexie'
import type { MinimindDB } from '../../types/database'

const DB_NAME = 'minimind'
export const db = new Dexie(DB_NAME) as MinimindDB

db.version(3).stores({
  notes: '++id, contextSlot, deletedAt, [contextSlot+deletedAt]',
  lists: '++id, contextSlot, deletedAt, [contextSlot+deletedAt]',
  contexts: '++id, deletedAt',
  labels: '++id, contextSlot, deletedAt, [contextSlot+deletedAt]',
  tasks: '++id, contextSlot, deletedAt, [contextSlot+deletedAt]',
  preferences: '++key'
})

await Promise.all([
  db.notes.count(),
  db.lists.count(),
  db.contexts.count(),
  db.labels.count(),
  db.tasks.count(),
  db.preferences.count()
])
