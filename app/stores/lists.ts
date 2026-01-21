import { defineStore } from 'pinia'
import { useDatabase } from '../composables/useDatabase'
import { useContextsStore } from '../stores/contexts'
import type { List } from '../../types/content'
import { liveQuery } from 'dexie'

export const useListsStore = defineStore('lists', () => {
  const dbOps = useDatabase()
  const contextsStore = useContextsStore()

  const lists = ref<List[]>([])
  const sortBy = ref<string>('modification')
  const sortOrder = ref<string>('desc')

  let subscription: { unsubscribe: () => void } | null = null

  function subscribe(slot: number) {
    if (subscription) {
      subscription.unsubscribe()
    }

    const observable = liveQuery(() =>
      dbOps.getItemsByContext<List>('lists', slot)
    )

    subscription = observable.subscribe((newLists) => {
      lists.value = newLists
    })
  }

  // Resubscribe to notes when the current context changes
  watch(
    () => contextsStore.currentContext?.slot,
    (slot) => {
      if (slot !== undefined) {
        subscribe(slot)
      }
    },
    { immediate: true }
  )

  /**
   * Mapping of sort options to sorting functions.
   */
  const sortStrategies: { [key: string]: (a: List, b: List) => number } = {
    modification: (a: List, b: List) => a.updatedAt - b.updatedAt,
    creation: (a: List, b: List) => a.createdAt - b.createdAt,
    title: (a: List, b: List) => b.title.localeCompare(a.title) as number
  }

  /**
   * Computes the sorted lists based on the current sort order and strategy.
   * @returns An array of sorted lists.
   */
  const sortedLists = computed(() => {
    const sorted = [...lists.value].sort(sortStrategies[sortBy.value])
    return sortOrder.value === 'desc' ? sorted.reverse() : sorted
  })

  /**
   * Loads all lists from the database that belong to the current context.
   * If there is no current context, this function logs an error and returns.
   * @returns A promise that resolves when the lists are loaded.
   */
  async function loadLists() {
    lists.value = [] as List[]

    if (!contextsStore.currentContext) {
      console.error('No current context')
      return
    }

    try {
      const contextLists = await dbOps.getItemsByContext<List>(
        'lists',
        contextsStore.currentContext.slot
      )
      lists.value = contextLists
    } catch (error) {
      console.error('Error loading lists', error)
    }
  }

  async function getListById(id: string): Promise<List | null> {
    const list = await dbOps.getItemById<List>('lists', id)
    return list ?? null
  }

  /**
   * Adds a new list with the given title and the current context's ID.
   * If there is no current context, this function returns null.
   * @param title - The title of the new list.
   * @returns A promise that resolves with the newly created list or null if there is no current context.
   */
  async function addNewList(title: string): Promise<List | null> {
    if (!contextsStore.currentContext) {
      return null
    }

    const newList: Partial<List> = {
      title: title,
      items: [],
      contextSlot: contextsStore.currentContext.slot
    }

    try {
      const createdList = await dbOps.addItem('lists', newList)
      console.log('created list', createdList)
      lists.value.push(createdList as List)
      return createdList as List
    } catch (error) {
      console.error('Error creating list', error)
      return null
    }
  }

  /**
   * Updates a list in the database.
   * @param id - The ID of the list to update.
   * @param updates - An object containing the fields to update.
   * @returns A promise that resolves when the list is updated.
   */
  async function updateList(
    updates: Partial<List & { id: string }>
  ): Promise<void> {
    if (!updates.id) return
    const id = updates.id

    try {
      const safeUpdates = {
        ...updates
      }
      const updatedList = await dbOps.updateItem('lists', safeUpdates)

      const index = lists.value.findIndex((n: List) => n.id === id)
      if (index !== -1 && lists.value[index] !== undefined) {
        lists.value[index] = {
          ...lists.value[index],
          ...safeUpdates
        }
      }
      if (updates.deletedAt === null) {
        lists.value.push(updatedList as List)
      }
    } catch (error) {
      console.error(error)
    }
  }

  /**
   * Removes a list from the database.
   * @param id - The ID of the list to remove.
   * @returns A promise that resolves when the list is removed.
   */
  async function removeList(id: string) {
    await updateList({ id: id, deletedAt: Date.now() })
  }

  /**
   * Restores a previously deleted list.
   * @param id - The ID of the list to restore.
   * @returns A promise that resolves when the list is restored.
   */
  async function restoreList(id: string) {
    await updateList({ id: id, deletedAt: null })
  }

  async function setSortBy(option: string) {
    sortBy.value = option
    await dbOps.setPreference('notes_sort_by', option)
  }

  async function toggleSortOrder() {
    sortOrder.value = sortOrder.value === 'asc' ? 'desc' : 'asc'
    await dbOps.setPreference('notes_sort_order', sortOrder.value)
  }

  async function loadSortPreferences() {
    sortBy.value =
      (await dbOps.getPreference('notes_sort_by')) ?? 'modification'
    sortOrder.value = (await dbOps.getPreference('notes_sort_order')) ?? 'desc'
  }

  return {
    lists,
    sortBy,
    sortOrder,
    sortedLists,
    loadLists,
    getListById,
    addNewList,
    updateList,
    removeList,
    restoreList,
    setSortBy,
    toggleSortOrder,
    loadSortPreferences
  }
})
