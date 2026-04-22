import { defineStore } from 'pinia'
import type { JournalEntry } from '../../types/content'
import { useEntityStore } from '../composables/useEntityStore'

export const useEntriesStore = defineStore('entries', () => {
  const {
    items: entries,
    sortedItems,
    getById,
    add,
    update,
    remove,
    restore
  } = useEntityStore<JournalEntry>({
    table: 'entries',
    defaultSortBy: 'creation',
    defaultSortOrder: 'desc'
  })

  /**
   * Retrieves a journal entry by its ID.
   * @param id - The entry ID
   * @returns The entry or null if not found
   */
  async function getEntryById(id: string): Promise<JournalEntry | null> {
    return getById(id)
  }

  /**
   * Adds a new journal entry with the given markdown content.
   * @param content - The markdown content of the entry
   * @returns The created entry or null on failure
   */
  async function addEntry(content: string): Promise<JournalEntry | null> {
    return add({ content } as Partial<JournalEntry>)
  }

  /**
   * Updates an existing journal entry.
   * @param updates - Partial entry fields including id
   */
  async function updateEntry(
    updates: Partial<JournalEntry & { id: string }>
  ): Promise<void> {
    return update(updates)
  }

  /**
   * Soft-deletes a journal entry.
   * @param id - The entry ID to remove
   */
  async function removeEntry(id: string): Promise<void> {
    return remove(id)
  }

  /**
   * Restores a soft-deleted journal entry.
   * @param id - The entry ID to restore
   */
  async function restoreEntry(id: string): Promise<void> {
    return restore(id)
  }

  return {
    entries,
    sortedItems,
    getEntryById,
    addEntry,
    updateEntry,
    removeEntry,
    restoreEntry
  }
})
