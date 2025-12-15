import Dexie from 'dexie'
import type { MinimindDB } from '../../types/database'
import { useDebounceFn } from '@vueuse/core'

const DB_NAME = 'minimind'
export const db = new Dexie(DB_NAME) as MinimindDB

db.version(2).stores({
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

const debouncedSync = useDebounceFn(() => {
  console.log('Syncing...')
}, 1000)

export function setupSyncHooks() {
  db.contexts.hook('creating', () => {
    debouncedSync()
  })
  db.contexts.hook('updating', () => {
    debouncedSync()
  })
  db.contexts.hook('deleting', () => {
    debouncedSync()
  })
  db.notes.hook('creating', () => {
    debouncedSync()
  })
  db.notes.hook('updating', () => {
    debouncedSync()
  })
  db.notes.hook('deleting', () => {
    debouncedSync()
  })
  db.tasks.hook('creating', () => {
    debouncedSync()
  })
  db.tasks.hook('updating', () => {
    debouncedSync()
  })
  db.tasks.hook('deleting', () => {
    debouncedSync()
  })

  db.lists.hook('creating', () => {
    debouncedSync()
  })
  db.lists.hook('updating', () => {
    debouncedSync()
  })
  db.lists.hook('deleting', () => {
    debouncedSync()
  })

  db.labels.hook('creating', () => {
    debouncedSync()
  })
  db.labels.hook('updating', () => {
    debouncedSync()
  })
  db.labels.hook('deleting', () => {
    debouncedSync()
  })

  db.preferences.hook('creating', () => {
    debouncedSync()
  })
  db.preferences.hook('updating', () => {
    debouncedSync()
  })
  db.preferences.hook('deleting', () => {
    debouncedSync()
  })
}
