import { defineStore } from 'pinia'
import type { Note } from '../../types/content'
import type { SortByOption } from '../../types/sorting'
import { useDatabase } from '../composables/useDatabase'
import { useContextsStore } from '../stores/contexts'
import { liveQuery } from 'dexie'
import { tryCatch } from '../utils/result'

export const useNotesStore = defineStore('notes', () => {
  const dbOps = useDatabase()
  const contextsStore = useContextsStore()

  const notes = ref<Note[]>([])
  const sortBy = ref<string>('modification')
  const sortOrder = ref<string>('desc')

  let subscription: { unsubscribe: () => void } | null = null

  function subscribe(contextId: string) {
    if (subscription) {
      subscription.unsubscribe()
    }

    const observable = liveQuery(() =>
      dbOps.getItemsByContext<Note>('notes', contextId)
    )

    subscription = observable.subscribe((newNotes) => {
      notes.value = newNotes
    })
  }

  // Resubscribe to notes when the current context changes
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
  const sortStrategies: { [key: string]: (a: Note, b: Note) => number } = {
    modification: (a: Note, b: Note) => a.updatedAt - b.updatedAt,
    creation: (a: Note, b: Note) => a.createdAt - b.createdAt,
    title: (a: Note, b: Note) => b.title.localeCompare(a.title) as number
  }

  const favouriteNotes = computed(() => notes.value.filter((n) => n.favourite))

  const regularNotes = computed(() => notes.value.filter((n) => !n.favourite))

  const sortedFavouriteNotes = computed(() => {
    const sorted = [...favouriteNotes.value].sort(sortStrategies[sortBy.value])
    return sortOrder.value === 'desc' ? sorted.reverse() : sorted
  })

  const sortedRegularNotes = computed(() => {
    const sorted = [...regularNotes.value].sort(sortStrategies[sortBy.value])
    return sortOrder.value === 'desc' ? sorted.reverse() : sorted
  })

  /**
   * Creates a preview of the given content string.
   * If the content is longer than previewLength, it will be truncated
   * and '...' will be appended to the end of the string.
   * @param {string | undefined} content - The string to create a preview of.
   * @returns {string} A preview of the content string.
   * @private
   */
  function createPreview(content: string | undefined): string {
    if (!content) return ''
    const safeContent = content.replace(/(<([^>]+)>)/gi, ' ')
    const previewLength = 128
    return `${safeContent.substring(0, previewLength)}${
      safeContent.length > previewLength ? '...' : ''
    }`
  }

  function subscribeToNotes(contextId: string) {
    const observable = liveQuery(() =>
      dbOps.getItemsByContext<Note>('notes', contextId)
    )

    observable.subscribe((newNotes) => {
      notes.value = newNotes
    })
  }

  async function getNoteById(id: string): Promise<Note | null> {
    const note = await dbOps.getItemById<Note>('notes', id)
    return note ?? null
  }

  async function addNewNote(newTitle: string): Promise<Note | null> {
    if (!contextsStore.currentContext) return null

    const newNote: Partial<Note> = {
      title: newTitle,
      labels: [],
      contextSlot: contextsStore.currentContext.slot,
      contextId: contextsStore.currentContext.id
    }

    const result = await tryCatch(() => dbOps.addItem('notes', newNote))
    if (!result.ok) {
      console.error('Failed to add note:', result.error)
      return null
    }
    return result.value as Note
  }

  /**
   * Updates a note in the database.
   * @param id - The ID of the note to update.
   * @param updates - An object containing the fields to update.
   * @returns A promise that resolves when the note is updated.
   */
  async function updateNote(
    updates: Partial<Note & { id: string }>
  ): Promise<void> {
    if (!updates.id) return
    const id = updates.id

    const safeUpdates = {
      ...updates,
      preview: createPreview(updates.content)
    }
    const result = await tryCatch(() => dbOps.updateItem('notes', safeUpdates))
    if (!result.ok) {
      console.error('Failed to update note:', result.error)
      return
    }

    const index = notes.value.findIndex((n) => n.id === id)
    if (index !== -1 && notes.value[index] !== undefined) {
      notes.value[index] = { ...notes.value[index], ...safeUpdates }
    }
    if (updates.deletedAt === null) {
      notes.value.push(result.value as Note)
    }
  }

  /**
   * Removes a note from the database.
   * @param id - The ID of the note to remove.
   * @returns A promise that resolves when the note is removed.
   */
  async function removeNote(id: string) {
    await updateNote({ id: id, deletedAt: Date.now() })
  }

  async function removeNotesInBulk(ids: string[]) {
    for (const id of ids) {
      await removeNote(id)
    }
  }

  /**
   * Restores a previously deleted note.
   * @param id - The ID of the note to restore.
   * @returns A promise that resolves when the note is restored.
   */
  async function restoreNote(id: string) {
    await updateNote({ id: id, deletedAt: null })
  }

  async function restoreNotesInBulk(ids: string[]) {
    for (const id of ids) {
      await restoreNote(id)
    }
  }

  async function moveNotesToAnotherContext(
    ids: string[],
    contextId: string,
    slot: number
  ) {
    for (const id of ids) {
      await updateNote({ id, contextId, contextSlot: slot })
    }
  }

  /**
   * Sets the sort option for the notes Note.
   * @param option - The sort option to set. Must be one of 'by_modification', 'by_creation', or 'by_title'.
   * @returns A promise that resolves when the sort option is set.
   */
  async function setSortBy(option: SortByOption) {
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

  async function toggleFavouriteNote(id: string) {
    await updateNote({
      id: id,
      favourite: !notes.value.find((n) => n.id === id)?.favourite
    })
  }

  async function toggleFavouriteNotesInBulk(ids: string[]) {
    const selectedNotes = notes.value.filter((n) => ids.includes(n.id))
    const allFavourite = selectedNotes.every((n) => n.favourite)
    const newValue = !allFavourite

    for (const id of ids) {
      await updateNote({ id, favourite: newValue })
    }
  }

  return {
    notes,
    sortBy,
    sortOrder,
    sortedFavouriteNotes,
    sortedRegularNotes,
    subscribeToNotes,
    getNoteById,
    addNewNote,
    updateNote,
    removeNote,
    moveNotesToAnotherContext,
    removeNotesInBulk,
    restoreNote,
    restoreNotesInBulk,
    setSortBy,
    toggleSortOrder,
    loadSortPreferences,
    toggleFavouriteNote,
    toggleFavouriteNotesInBulk
  }
})
