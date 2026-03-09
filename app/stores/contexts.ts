import { liveQuery } from 'dexie'
import type { Context, TasksProgressMode } from '../../types/content'
import { useDatabase } from '../composables/useDatabase'
import { CONTEXT_COLOR_NAMES } from '../constants/colors'
import { MAX_CONTEXTS } from '../constants/contexts'
import { tryCatch } from '../utils/result'

const LAST_SELECTED_CONTEXT_KEY = 'lastSelectedContext'

export const useContextsStore = defineStore('contexts', () => {
  const dbOps = useDatabase()

  const nuxtApp = useNuxtApp()
  const { t } = nuxtApp.$i18n

  type ContentType = 'notes' | 'tasks' | 'lists'

  const contexts = ref<Context[]>([])
  const currentContext = ref<Context>()
  const isInitialized = ref<boolean>(false)
  const isShowingContexts = ref<boolean>(false)
  const isSwitchingContexts = ref<boolean>(false)
  const pendingMove = ref<{ type: ContentType; ids: string[] } | null>(null)

  const contextObservable = liveQuery(async () => {
    return dbOps.getItems<Context>('contexts')
  })

  contextObservable.subscribe((newContexts) => {
    contexts.value = newContexts
  })

  const availableColors = computed(() => {
    const usedColors = new Set(
      contexts.value.map((context: Context) => context.color)
    )
    return CONTEXT_COLOR_NAMES.filter(
      (colorName: string) => !usedColors.has(colorName)
    )
  })

  function openContextSwitcher() {
    isSwitchingContexts.value = true
  }

  function openContextSwitcherForMove(type: ContentType, ids: string[]) {
    pendingMove.value = { type, ids }
    isSwitchingContexts.value = true
  }

  async function moveContentToContext(
    type: ContentType,
    ids: string[],
    targetContext: Context
  ) {
    const notesStore = useNotesStore()
    const tasksStore = useTasksStore()
    const listsStore = useListsStore()

    const moveActions: Record<
      ContentType,
      (ids: string[], contextId: string, slot: number) => Promise<void>
    > = {
      notes: (ids, contextId, slot) =>
        notesStore.moveNotesToAnotherContext(ids, contextId, slot),
      tasks: (ids, contextId, slot) =>
        tasksStore.moveTasksToAnotherContext(ids, contextId, slot),
      lists: (ids, contextId, slot) =>
        listsStore.moveListsToAnotherContext(ids, contextId, slot)
    }

    await moveActions[type](ids, targetContext.id, targetContext.slot)
  }

  function clearPendingMove() {
    pendingMove.value = null
    isSwitchingContexts.value = false
  }

  /**
   * Returns the next available color from the CONTEXT_COLOR_NAMES array.
   * If there are available colors, it returns the first one, otherwise it returns the first color from the array.
   *
   * @returns The next available color as a string.
   */
  function getNextAvailableColor(): string {
    return (availableColors.value[0] as string) ?? CONTEXT_COLOR_NAMES[0]
  }

  /**
   * Returns the next available numeric ID (1-6) or null if all slots are taken.
   *
   * @returns The next available ID (1-6) or null if no slots available.
   */
  function getNextAvailableSlot(): number | null {
    const usedSlotsSet = new Set(
      contexts.value.map((context: Context) => context.slot)
    )

    for (let slot = 1; slot <= MAX_CONTEXTS; slot++) {
      if (!usedSlotsSet.has(slot)) {
        return slot
      }
    }

    return null // All slots are taken
  }

  /**
   * Opens the context selector.
   *
   * This function sets the isShowingContexts flag to true, which shows the context selector.
   */
  function openContextSelector() {
    isShowingContexts.value = true
  }

  /**
   * Initializes the contexts store.
   *
   * This function loads the contexts from the database and sets the last used context as current context.
   * If there are no contexts in the database, it creates the default contexts and sets the first one as current context.
   *
   * @returns A void promise that resolves when the contexts are initialized.
   */
  async function initializeContexts(): Promise<void> {
    const loadedContexts = await dbOps.get<Context>('contexts')
    contexts.value = loadedContexts.sort((a, b) => a.position - b.position)

    // 1. Check if there are contexts in the database and select the last one used as current context, if not, select the first one
    if (contexts.value && contexts.value.length > 0) {
      const lastContextSlot = Number(getLastcontextSlot())

      const validLastSlot =
        lastContextSlot >= 1 && lastContextSlot <= MAX_CONTEXTS
          ? lastContextSlot
          : null

      const selectedcontextSlot = validLastSlot ?? contexts.value[0]?.slot
      currentContext.value = contexts.value.find(
        (context: Context) => context.slot === selectedcontextSlot
      )
    } else {
      // 2. If there are no contexts, set default contexts and select the first one as current context
      contexts.value = await getDefaultContexts()
      currentContext.value = contexts.value[0]
      storeLastcontextSlot(contexts.value[0]!)
      isInitialized.value = true
    }
  }

  /**
   * Stores the given context in the local storage as the last used context.
   *
   * @param context The context to store as the last used context.
   */
  function storeLastcontextSlot(context: Context) {
    localStorage.setItem(LAST_SELECTED_CONTEXT_KEY, context.slot.toString())
  }

  /**
   * Returns the last used context ID from local storage, or null if it doesn't exist.
   *
   * @returns The last used context ID, or null if it doesn't exist.
   */
  function getLastcontextSlot(): number | null {
    const lastSelectedContext = localStorage.getItem(LAST_SELECTED_CONTEXT_KEY)
    return lastSelectedContext ? Number(lastSelectedContext) : null
  }

  function getNextAvailablePosition(): number {
    return contexts.value.length
  }

  /**
   * Gets the default contexts and creates them in the database if they don't
   * exist.
   *
   * The default contexts are:
   * - Personal
   * - Work
   *
   * If the contexts don't exist in the database, it creates them and assigns
   * them a random id and the first two colors of the `DEFAULT_COLORS` array.
   *
   * @returns A promise that resolves with an array of Context objects.
   */
  async function getDefaultContexts(): Promise<Context[]> {
    const defaultContexts: Array<{
      slot: number
      position: number
      name: string
      color: string
    }> = [
      {
        slot: 1,
        position: 1,
        name: t('contexts.defaults.life'),
        color: CONTEXT_COLOR_NAMES[0]!
      }
    ]

    const result = await tryCatch(() =>
      Promise.all(
        defaultContexts.map((context) =>
          dbOps.addItem('contexts', context as Context)
        )
      )
    )
    if (!result.ok) {
      console.error('Failed to create default contexts:', result.error)
      return []
    }
    return result.value as Context[]
  }

  /**
   * Checks if there are contexts in the database.
   *
   * @returns A promise that resolves with a boolean indicating whether there are contexts in the database.
   */
  async function checkIfTheresContexts(): Promise<boolean> {
    const loadedContexts = await dbOps.get<Context>('contexts')

    return loadedContexts.length > 0
  }

  /**
   * Add a new context.
   *
   * This function creates a new context with a UUID as id, the translated name
   * "New context" and the next available color from the DEFAULT_COLORS array.
   * Then, it adds the new context to the contexts array and to the database.
   */
  async function addNewContext(name: string): Promise<Context | null> {
    if (
      contexts.value.length >= MAX_CONTEXTS ||
      getNextAvailableSlot() === null
    ) {
      console.warn('Max number of contexts reached')
      return null
    }

    const context = {
      slot: getNextAvailableSlot(),
      position: getNextAvailablePosition(),
      name: name,
      color: getNextAvailableColor()
    }

    const result = await tryCatch(() =>
      dbOps.addItem('contexts', context as Context)
    )
    if (!result.ok) {
      console.error('Failed to add context:', result.error)
      return null
    }
    return result.value as Context
  }

  /**
   * Updates a context.
   *
   * This function updates a context with the given `id` with the given properties.
   * It updates the context in the database and in the `contexts` array if the context
   * is found in the array. If the update fails, the function returns early without
   * modifying the state.
   *
   * @param context The context to update. Must have an `id` property.
   */
  async function updateContext(context: Partial<Context & { id: string }>) {
    if (!context.id) return
    const updates = { ...context }

    if (updates.name) {
      updates.name = updates.name.slice(0, 32)
    }

    const result = await tryCatch(() => dbOps.updateItem('contexts', updates))
    if (!result.ok) {
      console.error('Failed to update context:', result.error)
      return
    }
    if (!result.value) return

    const index = contexts.value.findIndex((c) => c.id === context.id)
    if (index !== -1 && contexts.value[index] !== undefined) {
      contexts.value[index] = { ...contexts.value[index], ...result.value }
    }

    if (currentContext.value?.id === context.id) {
      currentContext.value = result.value as Context
    }
  }

  /**
   * Removes a context.
   *
   * If the context to be removed is the only active context, this function does
   * nothing. Otherwise, it marks the context as deleted by setting its `deletedAt`
   * property to the current timestamp. If the current context is the one being
   * removed, it sets the current context to the first active context that is not
   * being removed.
   * @param id The ID of the context to remove.
   */
  async function removeContext(id: string) {
    if (contexts.value.length === 1) {
      return
    }

    // Cascade soft-delete all content belonging to this context so that
    // the deletions propagate to remote on next sync and other devices
    // download them. This prevents orphaned content from reappearing
    // in a new context that reuses the same slot.
    const now = Date.now()
    const { db } = useDatabase()
    await db.notes
      .where('contextId')
      .equals(id)
      .modify({ deletedAt: now, updatedAt: now })
    await db.tasks
      .where('contextId')
      .equals(id)
      .modify({ deletedAt: now, updatedAt: now })
    await db.lists
      .where('contextId')
      .equals(id)
      .modify({ deletedAt: now, updatedAt: now })
    await db.labels
      .where('contextId')
      .equals(id)
      .modify({ deletedAt: now, updatedAt: now })

    await updateContext({ id: id, deletedAt: Date.now() })

    if (currentContext.value?.id === id) {
      const activeContexts = contexts.value.filter(
        (c) => c.deletedAt === null && c.id !== id
      )
      setCurrentContext(activeContexts[0] as Context)
    }
  }

  /**
   * Restores a soft deleted context by its ID.
   *
   * This function sets the `deletedAt` property of the context with the given ID to null.
   * @param id The ID of the context to restore.
   */
  async function restoreContext(id: string) {
    await updateContext({ id: id, deletedAt: null })
  }

  async function deleteContextBySlot(slot: number) {
    if (contexts.value.length === 1) {
      return
    }

    await dbOps.deleteContext(slot)

    if (currentContext.value?.slot === slot) {
      setCurrentContext(contexts.value[0] as Context)
    }
  }

  /**
   * Sets the current context to the given context.
   *
   * This function sets the `currentContext` to the given context and saves the
   * context ID to the database in the `lastSelectedContext` metadata.
   *
   * @param context The context to set as the current context.
   */
  async function setCurrentContext(context: Context) {
    currentContext.value = context
    localStorage.setItem(LAST_SELECTED_CONTEXT_KEY, context.slot.toString())
  }

  /** The tasks progress mode of the current context ('list' or 'kanban'). Defaults to 'list'. */
  const currentTasksProgressMode = computed<TasksProgressMode>(() =>
    currentContext.value?.tasksProgressMode ?? 'list'
  )

  /**
   * Sets the tasks progress mode of a context. When switching to kanban, migrates
   * existing tasks so they get an initial progress value.
   *
   * @param contextId - The ID of the context to update.
   * @param mode - The target mode ('list' or 'kanban').
   */
  async function setTasksProgressMode(contextId: string, mode: TasksProgressMode) {
    await updateContext({ id: contextId, tasksProgressMode: mode })

    if (mode === 'kanban') {
      const tasksStore = useTasksStore()
      await tasksStore.migrateTasksToKanban()
    }
  }

  /**
   * Updates the order of contexts.
   *
   * This function takes an array of Context objects, maps over it to update the
   * position property of each context, and then updates the contexts in the
   * database in bulk.
   *
   * @param {Context[]} items The array of Context objects to update.
   */
  async function updateContextOrder(items: Context[]) {
    const updatedContexts = items.map((context, index) => ({
      ...context,
      position: index
    }))

    const result = await tryCatch(() =>
      dbOps.updateInBulk('contexts', updatedContexts)
    )
    if (!result.ok) {
      console.error('Failed to update context order:', result.error)
    }
  }

  return {
    contexts,
    currentContext,
    availableColors,
    isInitialized,
    isShowingContexts,
    isSwitchingContexts,
    pendingMove,
    initializeContexts,
    openContextSelector,
    openContextSwitcher,
    openContextSwitcherForMove,
    moveContentToContext,
    clearPendingMove,
    checkIfTheresContexts,
    addNewContext,
    updateContext,
    removeContext,
    restoreContext,
    deleteContextBySlot,
    setCurrentContext,
    updateContextOrder,
    currentTasksProgressMode,
    setTasksProgressMode
  }
})
