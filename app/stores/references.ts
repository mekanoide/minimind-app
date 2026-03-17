import { defineStore } from 'pinia'
import type { Reference } from '../../types/content'
import { useEntityStore } from '../composables/useEntityStore'

export const useReferencesStore = defineStore('references', () => {
  const {
    items: references,
    sortBy,
    sortOrder,
    sortedItems: sortedReferences,
    getById,
    add,
    update,
    remove,
    removeBulk,
    restore,
    restoreBulk,
    setSortBy,
    toggleSortOrder,
    loadSortPreferences
  } = useEntityStore<Reference>({
    table: 'references',
    sortPreferencePrefix: 'references',
    sortStrategies: {
      title: (a: Reference, b: Reference) =>
        b.name.localeCompare(a.name) as number
    }
  })

  /**
   * Retrieves a reference by its ID.
   * @param id - The reference ID
   * @returns The reference or null if not found
   */
  async function getReferenceById(id: string): Promise<Reference | null> {
    return getById(id)
  }

  /**
   * Adds a new Reference with the given name.
   * @param name - The name of the new Reference.
   * @returns The created Reference or null on failure.
   */
  async function addNewReference(name: string): Promise<Reference | null> {
    return add({ name } as Partial<Reference>)
  }

  /**
   * Updates a Reference in the database.
   * @param updates - An object containing the fields to update.
   * @returns A promise that resolves when the Reference is updated.
   */
  async function updateReference(
    updates: Partial<Reference & { id: string }>
  ): Promise<void> {
    return update(updates)
  }

  /**
   * Removes a Reference from the database.
   * @param id - The ID of the Reference to remove.
   */
  async function removeReference(id: string): Promise<void> {
    return remove(id)
  }

  /**
   * Removes multiple references.
   * @param ids - Array of reference IDs to remove.
   */
  async function removeReferencesInBulk(ids: string[]): Promise<void> {
    return removeBulk(ids)
  }

  /**
   * Restores a previously deleted Reference.
   * @param id - The ID of the Reference to restore.
   */
  async function restoreReference(id: string): Promise<void> {
    return restore(id)
  }

  /**
   * Restores multiple previously deleted references.
   * @param ids - Array of reference IDs to restore.
   */
  async function restoreReferencesInBulk(ids: string[]): Promise<void> {
    return restoreBulk(ids)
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
