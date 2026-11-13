import { defineStore } from 'pinia'
import type { Label } from '../../types/content'
import { useContextsStore } from './contexts'
import { liveQuery } from 'dexie'
import { tryCatch } from '../utils/result'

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

    if (!contextsStore.currentContext) return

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
    const normalizedName = name.trim().toLowerCase().slice(0, 128)

    if (!normalizedName) return null

    const existingLabel = labels.value.find(
      (label: Label) => label.name.toLowerCase() === normalizedName
    )
    if (existingLabel) {
      return existingLabel
    }

    if (!contextsStore.currentContext) return null

    const newLabel: Partial<Label> = {
      name: normalizedName,
      contextId: contextsStore.currentContext.id
    }

    const result = await tryCatch(() => dbOps.addItem('labels', newLabel))
    if (!result.ok) {
      console.error('Failed to add label:', result.error)
      return null
    }
    return result.value as Label
  }

  /**
   * Removes a label by ID.
   *
   * This is a soft delete on purpose: a hard delete leaves nothing for the
   * shared Space's label channel to publish, so the other accounts would keep
   * the label forever. The views already filter `deletedAt` out.
   * @param {string} id - Label ID to remove
   * @returns {Promise<void>}
   */
  async function removeLabel(id: string): Promise<void> {
    const result = await tryCatch(() =>
      dbOps.updateItem('labels', { id, deletedAt: Date.now() })
    )
    if (!result.ok) {
      console.error('Failed to remove label:', result.error)
      return
    }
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
