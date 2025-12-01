import type { TableKey } from '../../types/database'
import type { Entity } from '../../types/content'
import { db } from '../services/db'
import type Dexie from 'dexie'

export function useDatabase() {
  async function get<T extends Entity>(table: TableKey): Promise<T[]> {
    return db[table].toArray() as unknown as T[]
  }

  async function getItems<T extends Entity>(key: TableKey): Promise<T[]> {
    return db[key]
      .filter((item: Entity) => item.deletedAt === null)
      .toArray() as unknown as T[]
  }

  async function getItemsByContext<T extends Entity>(
    key: TableKey,
    contextId: string
  ): Promise<T[]> {
    return (
      db[key]
        /*         .where({ contextId: contextId, deletedAt: null }) */
        .where('contextId')
        .equals(contextId)
        .filter((item: Entity) => item.deletedAt === null)
        .toArray() as unknown as T[]
    )
  }

  async function getItemById<T extends Entity>(
    key: TableKey,
    id: string
  ): Promise<T | undefined> {
    return db[key].get(id) as Promise<T | undefined>
  }

  async function addItem(
    key: TableKey,
    item: Omit<
      Entity,
      'id' | 'createdAt' | 'updatedAt' | 'deletedAt' | 'syncedAt'
    >
  ): Promise<Entity> {
    const newItem = {
      ...item,
      id: crypto.randomUUID(),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      deletedAt: null,
      syncedAt: null
    } as Entity
    await (db[key] as Dexie.Table<Entity>).add(newItem)
    return newItem
  }

  async function updateItem(
    key: TableKey,
    item: Partial<Entity & { id: string }>
  ): Promise<Entity | undefined> {
    if (!item.id) return
    const id = item.id
    const isUpdated = await (db[key] as Dexie.Table<Entity>).update(id, {
      ...item,
      updatedAt: Date.now()
    })
    if (!isUpdated) {
      throw new Error(`Item with id ${id} not found`)
    }
    const updatedItem = await getItemById(key, id)
    return updatedItem
  }

  async function removeItem(key: TableKey, id: string): Promise<void> {
    await db[key].delete(id)
  }

  async function deleteItem(key: TableKey, id: string): Promise<void> {
    await db[key].delete(id)
  }

  async function deleteContext(id: string): Promise<void> {
    db.transaction(
      'rw',
      db.contexts,
      db.notes,
      db.lists,
      db.tasks,
      async () => {
        Promise.all([
          db.notes.where('contextId').equals(id).delete(),
          db.lists.where('contextId').equals(id).delete(),
          db.tasks.where('contextId').equals(id).delete()
        ])
        await db.contexts.delete(id)
      }
    )
  }

  async function clearLocalDatabase(): Promise<void> {
    await Promise.all(db.tables.map((table: Dexie.Table) => table.clear()))
    window.location.reload()
  }

  async function getPreference(key: string): Promise<string | null> {
    const preference = await db.preferences.get(key)
    return preference?.value ?? null
  }

  async function setPreference(key: string, value: string): Promise<void> {
    await db.preferences.put({ key, value }, key)
  }

  return {
    get,
    getItemsByContext,
    getItems,
    getItemById,
    addItem,
    updateItem,
    removeItem,
    deleteItem,
    deleteContext,
    clearLocalDatabase,
    getPreference,
    setPreference
  }
}
