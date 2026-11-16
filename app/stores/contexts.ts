import { dbLiveQuery } from '../services/dbLiveQuery'
import type { Context } from '../../types/content'
import type { SharingRole } from '../../types/sharing'
import type { Space } from '../../types/v6'
import { useDatabase } from '../composables/useDatabase'
import { CONTEXT_COLOR_NAMES } from '../constants/colors'
import { MAX_CONTEXTS } from '../constants/contexts'
import { bridgeContextsToSpaces } from '../services/space-bridge'
import {
  clearSpaceSharingState,
  parseSharingPreferences
} from '../services/space-sharing'
import { contextToSpace } from '../utils/migration'
import { SharedSpaceMoveError } from '../utils/errors'
import { tryCatch } from '../utils/result'

const LAST_SELECTED_CONTEXT_KEY = 'lastSelectedContext'

/** How the local Space relates to its server copy. */
export type SpaceKind = 'owner' | 'member' | 'read_only'

export const useContextsStore = defineStore('contexts', () => {
  const dbOps = useDatabase()
  const database = dbOps.db

  type ContentType = 'notes' | 'tasks' | 'lists'

  const contexts = ref<Context[]>([])
  const currentContext = ref<Context>()
  const isInitialized = ref<boolean>(false)
  const isSwitchingContexts = ref<boolean>(false)
  // Last move that reached the stores. A page with a selection menu watches it
  // to drop the selection once the move has run, not when the dialog closes
  // (which also happens on cancel).
  const lastMove = ref<{ type: ContentType; ids: string[] } | null>(null)
  const pendingMove = ref<{ type: ContentType; ids: string[] } | null>(null)

  // The v5 `contexts` table still carries sync; the v6 `spaces` table is the
  // local source of truth for the navigation. Bridge v5 rows into Spaces, then
  // read the Spaces. Until ticket 08 lands, every local Space change is also
  // mirrored back into the v5 row so sync keeps working.
  const contextObservable = dbLiveQuery(() => database.contexts.toArray())

  contextObservable.subscribe(async (storedContexts) => {
    const result = await tryCatch(() =>
      bridgeContextsToSpaces(database, storedContexts as Context[])
    )
    if (!result.ok) {
      console.error('Failed to bridge contexts into Spaces:', result.error)
    }
  })

  const spaceObservable = dbLiveQuery(async () =>
    (await database.spaces.toArray())
      .filter((space) => space.deletedAt === null)
      .sort((a, b) => a.position - b.position)
  )

  spaceObservable.subscribe((spaces) => {
    contexts.value = spaces as unknown as Context[]
  })

  // Sharing state is written by the services (join, bootstrap, leave) into
  // `preferences`; the navigation reads it from here so a Space can be
  // labelled and write-guarded without opening the ShareDialog.
  const spaceRoles = ref<Record<string, SharingRole>>({})
  const readOnlySpaceIds = ref<Set<string>>(new Set())

  const sharingObservable = dbLiveQuery(() => database.preferences.toArray())

  sharingObservable.subscribe((rows) => {
    const { roles, readOnly } = parseSharingPreferences(rows)
    spaceRoles.value = roles
    readOnlySpaceIds.value = readOnly
  })

  function spaceKind(spaceId: string): SpaceKind {
    if (readOnlySpaceIds.value.has(spaceId)) return 'read_only'
    return spaceRoles.value[spaceId] === 'member' ? 'member' : 'owner'
  }

  /** True when this device holds a sharing marker for the Space. */
  function isSpaceShared(spaceId: string): boolean {
    return (
      spaceRoles.value[spaceId] !== undefined ||
      readOnlySpaceIds.value.has(spaceId)
    )
  }

  /**
   * Content may only move between personal Spaces: a shared Space's content is
   * a document in its server copy, and the sync cannot recreate it elsewhere.
   */
  function canMoveContentToSpace(targetId: string): boolean {
    const source = currentContext.value?.id
    return (
      !isSpaceShared(targetId) &&
      (source === undefined || !isSpaceShared(source))
    )
  }

  const isCurrentContextReadOnly = computed(
    () =>
      currentContext.value !== undefined &&
      readOnlySpaceIds.value.has(currentContext.value.id)
  )

  // Pending join requests per Space, filled by `useSharingRealtime`: the badge
  // is live, so the selector never needs to open the dialog to show it.
  const pendingRequestCounts = ref<Record<string, number>>({})

  function setPendingRequestCounts(counts: Record<string, number>) {
    pendingRequestCounts.value = counts
  }

  function pendingRequestsFor(spaceId: string): number {
    return pendingRequestCounts.value[spaceId] ?? 0
  }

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
    if (!canMoveContentToSpace(targetContext.id)) throw new SharedSpaceMoveError()

    const notesStore = useNotesStore()
    const tasksStore = useTasksStore()
    const listsStore = useListsStore()

    const moveActions: Record<
      ContentType,
      (ids: string[], contextId: string) => Promise<void>
    > = {
      notes: (ids, contextId) =>
        notesStore.moveNotesToAnotherContext(ids, contextId),
      tasks: (ids, contextId) =>
        tasksStore.moveTasksToAnotherContext(ids, contextId),
      lists: (ids, contextId) =>
        listsStore.moveListsToAnotherContext(ids, contextId)
    }

    await moveActions[type](ids, targetContext.id)
    lastMove.value = { type, ids: [...ids] }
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
   * Initializes the contexts store.
   *
   * This function loads the contexts from the database and sets the last used context as current context.
   * If there are no contexts in the database, it creates the default contexts and sets the first one as current context.
   *
   * @returns A void promise that resolves when the contexts are initialized.
   */
  async function initializeContexts(): Promise<void> {
    // Bridge the v5 rows first: a fresh account DB receives its contexts from
    // sync and has no Spaces yet.
    const storedContexts = await database.contexts.toArray()
    await bridgeContextsToSpaces(database, storedContexts as Context[])

    const activeContexts = (await database.spaces.toArray())
      .filter((space) => space.deletedAt === null)
      .sort((a, b) => a.position - b.position)
    contexts.value = activeContexts as unknown as Context[]

    if (contexts.value.length > 0) {
      const lastContextId = getLastcontextId()
      const selectedContextId = lastContextId ?? contexts.value[0]?.id
      currentContext.value = contexts.value.find(
        (context: Context) => context.id === selectedContextId
      )
    } else {
      currentContext.value = undefined
    }

    isInitialized.value = true
  }

  /**
   * Returns the last used context ID from local storage, or null if it doesn't exist.
   *
   * @returns The last used context ID, or null if it doesn't exist.
   */
  function getLastcontextId(): string | null {
    const lastSelectedContext = localStorage.getItem(LAST_SELECTED_CONTEXT_KEY)
    return lastSelectedContext ?? null
  }

  function getNextAvailablePosition(): number {
    return contexts.value.length
  }

  /**
   * Checks if there are contexts in the database.
   *
   * @returns A promise that resolves with a boolean indicating whether there are contexts in the database.
   */
  async function checkIfTheresContexts(): Promise<boolean> {
    const spaces = await database.spaces.toArray()

    return spaces.some((space) => space.deletedAt === null)
  }

  /**
   * Add a new context.
   *
   * This function creates a new context with a UUID as id, the translated name
   * "New context" and the next available color from the DEFAULT_COLORS array.
   * Then, it adds the new context to the contexts array and to the database.
   */
  async function addNewContext(name: string): Promise<Context | null> {
    if (contexts.value.length >= MAX_CONTEXTS) {
      console.warn('Max number of contexts reached')
      return null
    }

    const now = Date.now()
    const id = crypto.randomUUID()
    const position = getNextAvailablePosition()
    const space: Space = {
      id,
      name,
      color: getNextAvailableColor(),
      isDefault: contexts.value.length === 0,
      position,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      syncedAt: null
    }
    const context: Context = {
      id,
      name,
      color: space.color,
      position,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      syncedAt: null
    }

    const result = await tryCatch(() =>
      database.transaction(
        'rw',
        [database.spaces, database.contexts],
        async () => {
          await database.spaces.add(space)
          await database.contexts.add(context)
        }
      )
    )
    if (!result.ok) {
      console.error('Failed to add context:', result.error)
      return null
    }
    return space as unknown as Context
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
    const id = context.id
    const updatedAt = Date.now()

    const updates: Partial<Space> & Partial<Context> = { updatedAt }
    // A member, and any Space whose access is gone, cannot rename or recolour:
    // the metadata is sealed on the server with the Space key.
    if (context.name !== undefined && spaceKind(id) === 'owner') {
      updates.name = context.name.slice(0, 32)
    }
    if (context.color !== undefined && spaceKind(id) === 'owner') {
      updates.color = context.color
    }
    if (context.position !== undefined) updates.position = context.position
    if (context.deletedAt !== undefined) updates.deletedAt = context.deletedAt

    const result = await tryCatch(() =>
      database.transaction(
        'rw',
        [database.spaces, database.contexts],
        async () => {
          await database.contexts.update(id, updates)
          const changed = await database.spaces.update(id, updates)
          if (!changed) {
            const stored = await database.contexts.get(id)
            if (stored) {
              await database.spaces.put(
                contextToSpace(stored as Context, contexts.value.length === 0)
              )
            }
          }
        }
      )
    )
    if (!result.ok) {
      console.error('Failed to update context:', result.error)
      return
    }

    const index = contexts.value.findIndex((c) => c.id === id)
    if (index !== -1 && contexts.value[index] !== undefined) {
      contexts.value[index] = { ...contexts.value[index], ...updates }
    }

    if (currentContext.value?.id === id) {
      currentContext.value = { ...currentContext.value, ...updates } as Context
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
    await db.entries
      .where('contextId')
      .equals(id)
      .modify({ deletedAt: now, updatedAt: now })
    await db.documents
      .where('spaceId')
      .equals(id)
      .modify({ deletedAt: now, updatedAt: now })
    await db.space_labels
      .where('spaceId')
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

  /**
   * Deletes a read-only local copy: the Space and its content go, and the
   * sharing markers are dropped so it is never fetched again.
   *
   * Keeps the `removeContext` rule: the only Space of a scope stays.
   */
  async function deleteLocalCopy(id: string) {
    if (contexts.value.length === 1) return
    await removeContext(id)
    await clearSpaceSharingState(database, id)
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
    localStorage.setItem(LAST_SELECTED_CONTEXT_KEY, context.id)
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
    const updatedAt = Date.now()
    const result = await tryCatch(() =>
      database.transaction(
        'rw',
        [database.spaces, database.contexts],
        async () => {
          await database.contexts.bulkUpdate(
            items.map((context, index) => ({
              key: context.id,
              changes: { position: index, updatedAt }
            }))
          )
          await database.spaces.bulkUpdate(
            items.map((context, index) => ({
              key: context.id,
              changes: { position: index, updatedAt }
            }))
          )
        }
      )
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
    isSwitchingContexts,
    lastMove,
    pendingMove,
    spaceRoles,
    readOnlySpaceIds,
    isCurrentContextReadOnly,
    spaceKind,
    isSpaceShared,
    canMoveContentToSpace,
    pendingRequestCounts,
    setPendingRequestCounts,
    pendingRequestsFor,
    initializeContexts,
    openContextSwitcher,
    openContextSwitcherForMove,
    moveContentToContext,
    clearPendingMove,
    checkIfTheresContexts,
    addNewContext,
    updateContext,
    removeContext,
    deleteLocalCopy,
    restoreContext,
    setCurrentContext,
    updateContextOrder
  }
})
