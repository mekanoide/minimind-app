import { defineStore } from 'pinia'
import type { Label } from '../../types/content'
import { useContextsStore } from './contexts'
import { liveQuery } from 'dexie'

export const useLabelsStore = defineStore('labels', () => {
  const dbOps = useDatabase()
  const contextsStore = useContextsStore()

  const labels = ref<Label[]>([])
  const isLoaded = ref<boolean>(false)

  let subscription: { unsubscribe: () => void } | null = null

  function subscribe(contextId: string) {
    if (subscription) {
      subscription.unsubscribe()
    }

    const observable = liveQuery(() =>
      dbOps.getItemsByContext<Label>('labels', contextId)
    )

    subscription = observable.subscribe((newLabels) => {
      labels.value = newLabels
    })
  }

  // Resubscribe to labels when the current context changes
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
   * Loads all labels for the current context from the database
   * @returns {Promise<void>}
   */
  async function loadLabels(): Promise<void> {
    labels.value = []

    if (!contextsStore.currentContext) throw Error('No current context')

    const loadedLabels = await dbOps.getItemsByContext<Label>(
      'labels',
      contextsStore.currentContext.id
    )
    labels.value = loadedLabels
    isLoaded.value = true
  }

  /**
   * Creates a new label or returns existing one if name matches
   * @param {string} name - Label name
   * @returns {Promise<Label | null>} Created or existing label, null on error
   */
  async function addNewLabel(name: string): Promise<Label | null> {
    const normalizedName = name.trim().toLowerCase()

    const existingLabel = labels.value.find(
      (label: Label) => label.name.toLowerCase() === normalizedName
    )
    if (existingLabel) {
      return existingLabel
    }

    if (!contextsStore.currentContext) return null

    const newLabel: Partial<Label> = {
      name: name,
      contextSlot: contextsStore.currentContext.slot,
      contextId: contextsStore.currentContext.id
    }

    const createdLabel = await dbOps.addItem('labels', newLabel)

    if (!createdLabel) {
      return null
    }
    return createdLabel as Label
  }

  /**
   * Removes a label by ID
   * @param {string} id - Label ID to remove
   * @returns {Promise<void>}
   */
  async function removeLabel(id: string): Promise<void> {
    await dbOps.deleteItem('labels', id)
    // Optimistic UI update
    labels.value = labels.value.filter((label) => label.id !== id)
  }

  return {
    labels,
    isLoaded,
    loadLabels,
    addNewLabel,
    removeLabel
  }
})
