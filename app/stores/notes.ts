import { defineStore } from 'pinia'
import type { Note } from '../../types/content'
import type { SortByOption } from '../../types/sorting'
import { useDatabase } from '../composables/useDatabase'
import { useContextsStore } from '../stores/contexts'
import { liveQuery } from 'dexie'

export const useNotesStore = defineStore('notes', () => {
  const dbOps = useDatabase()
  const contextsStore = useContextsStore()

  const notes = ref<Note[]>([])
  const sortBy = ref<string>('modification')
  const sortOrder = ref<string>('desc')

  let subscription: { unsubscribe: () => void } | null = null

  function subscribe(slot: number) {
    if (subscription) {
      subscription.unsubscribe()
    }

    const observable = liveQuery(() =>
      dbOps.getItemsByContext<Note>('notes', slot)
    )

    subscription = observable.subscribe((newNotes) => {
      notes.value = newNotes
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
  const sortStrategies: { [key: string]: (a: Note, b: Note) => number } = {
    modification: (a: Note, b: Note) => a.updatedAt - b.updatedAt,
    creation: (a: Note, b: Note) => a.createdAt - b.createdAt,
    title: (a: Note, b: Note) => b.title.localeCompare(a.title) as number
  }

  /**
   * Computes the sorted notes based on the current sort order and strategy.
   * @returns An array of sorted notes.
   */
  const sortedNotes = computed(() => {
    const sorted = [...notes.value].sort(sortStrategies[sortBy.value])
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

  /**
   * Loads all notes from the database that belong to the current context.
   * If there is no current context, this function logs an error and returns.
   * @returns A promise that resolves when the notes are loaded.
   */
  async function loadNotes() {
    console.log('Loading notes...')
    notes.value = [] as Note[]

    if (!contextsStore.currentContext) {
      console.error('No current context')
      return
    }

    const contextNotes = await dbOps.getItemsByContext<Note>(
      'notes',
      contextsStore.currentContext.slot
    )
    console.log('Loaded notes', contextNotes)
    notes.value = contextNotes
  }

  function subscribeToNotes(slot: number) {
    const observable = liveQuery(() =>
      dbOps.getItemsByContext<Note>('notes', slot)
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
    if (!contextsStore.currentContext) {
      return null
    }

    const newNote: Partial<Note> = {
      title: newTitle,
      contextSlot: contextsStore.currentContext.slot
    }

    try {
      const createdNote = await dbOps.addItem('notes', newNote)
      notes.value.push(createdNote as Note)
      return createdNote as Note
    } catch (error) {
      console.error('Error creating note', error)
      return null
    }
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
    const updatedNote = await dbOps.updateItem('notes', safeUpdates)

    const index = notes.value.findIndex((n) => n.id === id)
    if (index !== -1 && notes.value[index] !== undefined) {
      notes.value[index] = {
        ...notes.value[index],
        ...safeUpdates
      }
    }
    if (updates.deletedAt === null) {
      notes.value.push(updatedNote as Note)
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

  /**
   * Restores a previously deleted note.
   * @param id - The ID of the note to restore.
   * @returns A promise that resolves when the note is restored.
   */
  async function restoreNote(id: string) {
    await updateNote({ id: id, deletedAt: null })
  }

  /**
   * Sets the sort option for the notes list.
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

  return {
    notes,
    sortBy,
    sortOrder,
    sortedNotes,
    loadNotes,
    subscribeToNotes,
    getNoteById,
    addNewNote,
    updateNote,
    removeNote,
    restoreNote,
    setSortBy,
    toggleSortOrder,
    loadSortPreferences
  }
})
