import { defineStore } from 'pinia'
import { useDatabase } from '../composables/useDatabase'
import type { Reference } from '../../types/content'
import { liveQuery } from 'dexie'

export const useReferencesStore = defineStore('references', () => {
  const dbOps = useDatabase()

  const contextsStore = useContextsStore()

  const references = ref<Reference[]>([])
  const sortBy = ref<string>('modification')
  const sortOrder = ref<string>('desc')

  let subscription: { unsubscribe: () => void } | null = null

  function subscribe(slot: number) {
    if (subscription) {
      subscription.unsubscribe()
    }

    const observable = liveQuery(() =>
      dbOps.getItemsByContext<Reference>('references', slot)
    )

    subscription = observable.subscribe((newReferences) => {
      references.value = newReferences
    })
  }

  // Resubscribe to References when the current context changes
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
  const sortStrategies: {
    [key: string]: (a: Reference, b: Reference) => number
  } = {
    modification: (a: Reference, b: Reference) => a.updatedAt - b.updatedAt,
    creation: (a: Reference, b: Reference) => a.createdAt - b.createdAt,
    title: (a: Reference, b: Reference) =>
      b.name.localeCompare(a.name) as number
  }

  /**
   * Computes the sorted References based on the current sort order and strategy.
   * @returns An array of sorted References.
   */
  const sortedReferences = computed(() => {
    const sorted = [...references.value].sort(sortStrategies[sortBy.value])
    return sortOrder.value === 'desc' ? sorted.reverse() : sorted
  })

  async function getReferenceById(id: string): Promise<Reference | null> {
    const reference = await dbOps.getItemById<Reference>('references', id)
    return reference ?? null
  }

  /**
   * Adds a new Reference with the given title and the current context's ID.
   * If there is no current context, this function returns null.
   * @param title - The title of the new Reference.
   * @returns A promise that resolves with the newly created Reference or null if there is no current context.
   */
  async function addNewReference(name: string): Promise<Reference | null> {
    const newReference: Partial<Reference> = {
      name
    }

    const createdReference = await dbOps.addItem('references', newReference)
    if (!createdReference) {
      return null
    }
    return createdReference as Reference
  }

  /**
   * Updates a Reference in the database.
   * @param id - The ID of the Reference to update.
   * @param updates - An object containing the fields to update.
   * @returns A promise that resolves when the Reference is updated.
   */
  async function updateReference(
    updates: Partial<Reference & { id: string }>
  ): Promise<void> {
    if (!updates.id) return
    const id = updates.id

    try {
      const safeUpdates = {
        ...updates
      }
      const updatedReference = await dbOps.updateItem('references', safeUpdates)

      const index = references.value.findIndex((n: Reference) => n.id === id)
      if (index !== -1 && references.value[index] !== undefined) {
        references.value[index] = {
          ...references.value[index],
          ...safeUpdates
        }
      }
      if (updates.deletedAt === null) {
        references.value.push(updatedReference as Reference)
      }
    } catch (error) {
      console.error(error)
    }
  }

  /**
   * Removes a Reference from the database.
   * @param id - The ID of the Reference to remove.
   * @returns A promise that resolves when the Reference is removed.
   */
  async function removeReference(id: string) {
    await updateReference({ id: id, deletedAt: Date.now() })
  }

  async function removeReferencesInBulk(ids: string[]) {
    for (const id of ids) {
      await removeReference(id)
    }
  }

  /**
   * Restores a previously deleted Reference.
   * @param id - The ID of the Reference to restore.
   * @returns A promise that resolves when the Reference is restored.
   */
  async function restoreReference(id: string) {
    await updateReference({ id: id, deletedAt: null })
  }

  async function restoreReferencesInBulk(ids: string[]) {
    for (const id of ids) {
      await restoreReference(id)
    }
  }

  async function setSortBy(option: string) {
    sortBy.value = option
    await dbOps.setPreference('References_sort_by', option)
  }

  async function toggleSortOrder() {
    sortOrder.value = sortOrder.value === 'asc' ? 'desc' : 'asc'
    await dbOps.setPreference('References_sort_order', sortOrder.value)
  }

  async function loadSortPreferences() {
    sortBy.value =
      (await dbOps.getPreference('References_sort_by')) ?? 'modification'
    sortOrder.value =
      (await dbOps.getPreference('References_sort_order')) ?? 'desc'
  }

  return {
    references,
    sortBy,
    sortOrder,
    sortedReferences,
    getReferenceById,
    addNewReference,
    updateReference,
    removeReference,
    removeReferencesInBulk,
    restoreReference,
    restoreReferencesInBulk,
    setSortBy,
    toggleSortOrder,
    loadSortPreferences
  }
})
