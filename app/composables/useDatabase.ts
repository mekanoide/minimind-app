import type { Change, HookCallback, TableKey } from '../../types/database'
import type { Entity } from '../../types/content'
import { db } from '../services/db'
import type Dexie from 'dexie'
import { liveQuery } from 'dexie'

export function useDatabase() {
  const subscriptions: Array<() => void> = []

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
    contextSlot: number
  ): Promise<T[]> {
    return (
      db[key]
        /*         .where({ contextSlot: contextSlot, deletedAt: null }) */
        .where('contextSlot')
        .equals(contextSlot)
        .and((item: Entity) => !item.deletedAt)
        .toArray() as unknown as T[]
    )
  }

  async function getItemById<T extends Entity>(
    key: TableKey,
    id: string
  ): Promise<T | undefined> {
    return db[key].get(id) as Promise<T | undefined>
  }

  async function getContext<Context>(slot: number): Promise<Context | null> {
    return db.contexts
      .where('slot')
      .equals(slot)
      .first() as Promise<Context | null>
  }

  /**
   * Adds multiple items to a table in the database in bulk.
   * This function is useful for seeding the database or for importing data.
   * @param key - The table to add items to
   * @param items - An array of items to add
   * @returns A promise that resolves when the items are added
   */
  async function addInBulk(key: TableKey, items: Entity[]): Promise<void> {
    if (items.length === 0) return
    await (db[key] as Dexie.Table<Entity>).bulkAdd(items)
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

  async function addItemWithId(key: TableKey, item: Entity): Promise<Entity> {
    await (db[key] as Dexie.Table<Entity>).add(item)
    return item
  }

  async function updateInBulk(key: TableKey, items: Entity[]): Promise<void> {
    if (items.length === 0) return
    // Transform to Dexie's bulkUpdate format
    const updates = items.map((item) => ({
      key: item.id,
      changes: {
        ...item,
        updatedAt: Date.now(),
        syncedAt: null
      }
    }))

    await (db[key] as Dexie.Table<Entity>).bulkUpdate(updates)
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

  async function deleteContext(slot: number): Promise<void> {
    const context = await db.contexts.where('slot').equals(slot).first()

    if (!context) {
      console.warn(`Context with slot ${slot} not found`)
      return
    }

    await db.transaction(
      'rw',
      db.contexts,
      db.notes,
      db.lists,
      db.tasks,
      async () => {
        await Promise.all([
          db.notes.where('contextSlot').equals(slot).delete(),
          db.lists.where('contextSlot').equals(slot).delete(),
          db.tasks.where('contextSlot').equals(slot).delete(),
          db.contexts.delete(context.id)
        ])
      }
    )
  }

  async function clearLocalDatabase(): Promise<void> {
    await Promise.all(db.tables.map((table: Dexie.Table) => table.clear()))
    window.location.reload()
  }

  async function getChanges() {
    return db.changes.toArray()
  }

  async function getChange(
    table: TableKey,
    itemId: string
  ): Promise<Change | null> {
    const result = (await db.changes.get({
      table: table,
      itemId: itemId
    })) as Change
    return result ?? null
  }

  async function clearChanges(): Promise<void> {
    await db.changes.clear()
  }

  async function addChange(change: Change): Promise<void> {
    await db.changes.add(change)
  }

  async function deleteChange(id: string): Promise<void> {
    await db.changes.where('id').equals(id).delete()
  }

  async function updateChange(id: string): Promise<void> {
    await db.changes.update(id, { timestamp: Date.now() })
  }

  async function getPreference(key: string): Promise<string | null> {
    const preference = await db.preferences.get(key)
    return preference?.value ?? null
  }

  async function setPreference(key: string, value: string): Promise<void> {
    await db.preferences.put({ key, value }, key)
  }

  function subscribeTo<T extends Entity>(
    table: TableKey,
    slot: number | null = null
  ) {
    const observable = liveQuery(async () => {
      if (slot !== null) {
        return db[table]
          .where('contextSlot')
          .equals(slot)
          .filter((item: Entity) => item.deletedAt === null)
          .toArray() as unknown as T[]
      }
      return db[table].toArray() as unknown as T[]
    })

    return observable
  }

  function subscribeToChanges(
    onCreated: HookCallback,
    onUpdated: HookCallback,
    onDeleted: HookCallback
  ) {
    const tables: TableKey[] = ['contexts', 'notes', 'tasks', 'lists', 'labels']

    for (const table of tables) {
      const createHandler = (primKey: string) => onCreated(table, primKey)
      const updateHandler = (_mods: object, primKey: string) =>
        onUpdated(table, primKey)
      const deleteHandler = (primKey: string) => onDeleted(table, primKey)

      db[table].hook('creating', createHandler)
      db[table].hook('updating', updateHandler)
      db[table].hook('deleting', deleteHandler)

      subscriptions.push(
        () => db[table].hook('creating').unsubscribe(createHandler),
        () => db[table].hook('updating').unsubscribe(updateHandler),
        () => db[table].hook('deleting').unsubscribe(deleteHandler)
      )
    }
  }

  function unsubscribeFromChanges() {
    subscriptions.forEach((unsub) => unsub())
    subscriptions.length = 0
  }

  return {
    db,
    get,
    getItemsByContext,
    getItems,
    subscribeTo,
    getItemById,
    getContext,
    addInBulk,
    addItem,
    addItemWithId,
    updateInBulk,
    updateItem,
    removeItem,
    deleteItem,
    deleteContext,
    clearLocalDatabase,
    getChanges,
    getChange,
    clearChanges,
    addChange,
    deleteChange,
    updateChange,
    getPreference,
    setPreference,
    subscribeToChanges,
    unsubscribeFromChanges
  }
}
