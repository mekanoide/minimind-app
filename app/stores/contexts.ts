import { liveQuery } from 'dexie'
import type { Context } from '../../types/content'
import { useDatabase } from '../composables/useDatabase'
import { CONTEXT_COLOR_NAMES } from '../constants/colors'
import { MAX_CONTEXTS } from '../constants/contexts'

const LAST_SELECTED_CONTEXT_KEY = 'lastSelectedContext'

export const useContextsStore = defineStore('contexts', () => {
  const dbOps = useDatabase()

  const nuxtApp = useNuxtApp()
  const { t } = nuxtApp.$i18n

  const contexts = ref<Context[]>([])
  const currentContext = ref<Context>()
  const isInitialized = ref<boolean>(false)
  const isShowingContexts = ref<boolean>(false)

  const contextObservable = liveQuery(async () => {
    return dbOps.get<Context>('contexts')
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
      },
      {
        slot: 2,
        position: 2,
        name: t('contexts.defaults.work'),
        color: CONTEXT_COLOR_NAMES[6]!
      }
    ]

    const createdContexts = await Promise.all(
      defaultContexts.map((context) =>
        dbOps.addItem('contexts', context as Context)
      )
    )

    return createdContexts as Context[]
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
   * Loads the contexts from the database.
   *
   * If there are no contexts in the database, it initializes the contexts
   * and loads them. If there are contexts in the database, it simply loads
   * them.
   *
   * If there's no current context selected, it selects the first context
   * of the loaded contexts.
   */
  async function loadContexts() {
    const loadedContexts = await dbOps.get<Context>('contexts')
    contexts.value = loadedContexts

    if (contexts.value.length === 0) {
      initializeContexts()
      contexts.value = await get<Context>('contexts')

      if (!currentContext.value && contexts.value.length > 0) {
        currentContext.value = contexts.value[0] as Context
      }
    }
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

    const createdContext = await dbOps.addItem('contexts', context as Context)
    if (!createdContext) {
      return null
    }
    return createdContext as Context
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

    const updatedContext = await dbOps.updateItem('contexts', updates)
    if (!updatedContext) return

    const index = contexts.value.findIndex((c) => c.id === context.id)
    if (index !== -1 && contexts.value[index] !== undefined) {
      contexts.value[index] = {
        ...contexts.value[index],
        ...updatedContext
      }
    }

    if (currentContext.value?.id === context.id) {
      currentContext.value = updatedContext as Context
    }
  }

  /**
   * Deletes a context by its ID.
   *
   * This function deletes a context by its `id` from the database and from the
   * `contexts` array. If the context is the current context, it selects the first
   * available context. If there's only one context left, it does nothing.
   * If the deletion fails, the function returns early without modifying the state.
   *
   * @param id The ID of the context to delete.
   */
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

  async function updateContextOrder(items: Context[]) {
    const updatedContexts = items.map((context, index) => ({
      ...context,
      position: index,
      updatedAt: Date.now()
    }))
    await Promise.all(
      updatedContexts.map((context) => dbOps.updateItem('contexts', context))
    )
    contexts.value = [...updatedContexts]
  }

  return {
    contexts,
    currentContext,
    availableColors,
    isInitialized,
    isShowingContexts,
    initializeContexts,
    openContextSelector,
    checkIfTheresContexts,
    loadContexts,
    addNewContext,
    updateContext,
    deleteContextBySlot,
    setCurrentContext,
    updateContextOrder
  }
})
