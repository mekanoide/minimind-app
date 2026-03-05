import { defineStore } from 'pinia'
import { useDatabase } from '../composables/useDatabase'
import { useContextsStore } from '../stores/contexts'
import type { List } from '../../types/content'
import { liveQuery } from 'dexie'
import { tryCatch } from '../utils/result'

export const useListsStore = defineStore('lists', () => {
  const dbOps = useDatabase()
  const contextsStore = useContextsStore()

  const lists = ref<List[]>([])
  const sortBy = ref<string>('modification')
  const sortOrder = ref<string>('desc')

  let subscription: { unsubscribe: () => void } | null = null

  function subscribe(contextId: string) {
    if (subscription) {
      subscription.unsubscribe()
    }

    const observable = liveQuery(() =>
      dbOps.getItemsByContext<List>('lists', contextId)
    )

    subscription = observable.subscribe((newLists) => {
      lists.value = newLists
    })
  }

  // Resubscribe to lists when the current context changes
  watch(
    () => contextsStore.currentContext?.id,
    (contextId) => {
      if (contextId !== undefined) {
        subscribe(contextId)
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

  const favouriteLists = computed(() => lists.value.filter((n) => n.favourite))

  const regularLists = computed(() => lists.value.filter((n) => !n.favourite))

  const sortedFavouriteLists = computed(() => {
    const sorted = [...favouriteLists.value].sort(sortStrategies[sortBy.value])
    return sortOrder.value === 'desc' ? sorted.reverse() : sorted
  })

  const sortedRegularLists = computed(() => {
    const sorted = [...regularLists.value].sort(sortStrategies[sortBy.value])
    return sortOrder.value === 'desc' ? sorted.reverse() : sorted
  })

  /**
   * Computes the sorted lists based on the current sort order and strategy.
   * @returns An array of sorted lists.
   */
  const sortedLists = computed(() => {
    const sorted = [...lists.value].sort(sortStrategies[sortBy.value])
    return sortOrder.value === 'desc' ? sorted.reverse() : sorted
  })

  async function getListById(id: string): Promise<List | null> {
    const list = await dbOps.getItemById<List>('lists', id)
    if (!list) return null
    list.labels = list.labels ?? []
    return list
  }

  /**
   * Adds a new list with the given title and the current context's ID.
   * If there is no current context, this function returns null.
   * @param title - The title of the new list.
   * @returns A promise that resolves with the newly created list or null if there is no current context.
   */
  async function addNewList(title: string): Promise<List | null> {
    if (!contextsStore.currentContext) return null

    const newList: Partial<List> = {
      title: title,
      items: [],
      labels: [],
      contextSlot: contextsStore.currentContext.slot,
      contextId: contextsStore.currentContext.id
    }

    const result = await tryCatch(() => dbOps.addItem('lists', newList))
    if (!result.ok) {
      console.error('Failed to add list:', result.error)
      return null
    }
    return result.value as List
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

    const result = await tryCatch(() => dbOps.updateItem('lists', updates))
    if (!result.ok) {
      console.error('Failed to update list:', result.error)
      return
    }

    const index = lists.value.findIndex((n: List) => n.id === id)
    if (index !== -1 && lists.value[index] !== undefined) {
      lists.value[index] = { ...lists.value[index], ...updates }
    }
    if (updates.deletedAt === null) {
      lists.value.push(result.value as List)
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

  async function removeListsInBulk(ids: string[]) {
    for (const id of ids) {
      await removeList(id)
    }
  }

  /**
   * Restores a previously deleted list.
   * @param id - The ID of the list to restore.
   * @returns A promise that resolves when the list is restored.
   */
  async function restoreList(id: string) {
    await updateList({ id: id, deletedAt: null })
  }

  async function restoreListsInBulk(ids: string[]) {
    for (const id of ids) {
      await restoreList(id)
    }
  }

  async function setSortBy(option: string) {
    sortBy.value = option
    await dbOps.setPreference('lists_sort_by', option)
  }

  async function toggleSortOrder() {
    sortOrder.value = sortOrder.value === 'asc' ? 'desc' : 'asc'
    await dbOps.setPreference('lists_sort_order', sortOrder.value)
  }

  async function loadSortPreferences() {
    sortBy.value =
      (await dbOps.getPreference('lists_sort_by')) ?? 'modification'
    sortOrder.value = (await dbOps.getPreference('lists_sort_order')) ?? 'desc'
  }

  async function toggleFavouriteList(id: string) {
    await updateList({
      id: id,
      favourite: !lists.value.find((l) => l.id === id)?.favourite
    })
  }

  async function moveListsToAnotherContext(
    ids: string[],
    contextId: string,
    slot: number
  ) {
    for (const id of ids) {
      await updateList({ id, contextId, contextSlot: slot })
    }
  }

  async function toggleFavouriteListsInBulk(ids: string[]) {
    const selectedLists = lists.value.filter((l) => ids.includes(l.id))
    const allFavourite = selectedLists.every((l) => l.favourite)
    const newValue = !allFavourite

    for (const id of ids) {
      await updateList({ id, favourite: newValue })
    }
  }

  return {
    lists,
    sortBy,
    sortOrder,
    sortedLists,
    sortedFavouriteLists,
    sortedRegularLists,
    getListById,
    addNewList,
    updateList,
    removeList,
    removeListsInBulk,
    moveListsToAnotherContext,
    restoreList,
    restoreListsInBulk,
    setSortBy,
    toggleSortOrder,
    loadSortPreferences,
    toggleFavouriteList,
    toggleFavouriteListsInBulk
  }
})
