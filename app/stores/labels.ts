import { defineStore } from 'pinia'
import type { Label } from '../../types/content'
import { useContextsStore } from './contexts'

export const useLabelsStore = defineStore('labels', () => {
  const db = useDatabase()
  const contextsStore = useContextsStore()

  const labels = ref<Label[]>([])
  const isLoaded = ref<boolean>(false)

  /**
   * Loads all labels for the current context from the database
   * @returns {Promise<void>}
   */
  async function loadLabels(): Promise<void> {
    labels.value = []

    if (!contextsStore.currentContext) throw Error('No current context')

    const loadedLabels = await db.getItemsByContext<Label>(
      'labels',
      contextsStore.currentContext.slot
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

    const newLabel: Partial<Label> = {
      name: name
    }

    const createdLabel = await db.addItem('labels', newLabel)

    if (createdLabel) {
      labels.value.push(createdLabel as Label)
      return createdLabel as Label
    }

    return null
  }

  /**
   * Removes a label by ID
   * @param {string} id - Label ID to remove
   * @returns {Promise<void>}
   */
  async function removeLabel(id: string): Promise<void> {
    await db.deleteItem('labels', id)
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
