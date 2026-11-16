import { defineStore } from 'pinia'
import type { Label, List, Note, Task } from '../../types/content'
import { useContextsStore } from './contexts'
import { dbLiveQuery } from '../services/dbLiveQuery'
import { tryCatch } from '../utils/result'
import { countLabelUsage } from '../utils/labelUsage'

export const useLabelsStore = defineStore('labels', () => {
  const dbOps = useDatabase()
  const contextsStore = useContextsStore()

  const labels = ref<Label[]>([])
  const isLoaded = ref<boolean>(false)

  /** labelId -> how many notes, tasks and lists reference it in this Space. */
  const labelUsage = ref<Record<string, number>>({})

  /**
   * Label ids the content is filtered by. It lives in the store, not in a page,
   * so the sidebar and the page toolbar toggle the same filter.
   */
  const selectedLabelIds = ref<string[]>([])
  const isFiltering = computed(() => selectedLabelIds.value.length > 0)

  function setLabelFilter(ids: string[]): void {
    selectedLabelIds.value = [...new Set(ids)]
  }

  /** Adds or removes one label from the filter. */
  function toggleLabelFilter(id: string): void {
    selectedLabelIds.value = selectedLabelIds.value.includes(id)
      ? selectedLabelIds.value.filter((existing) => existing !== id)
      : [...selectedLabelIds.value, id]
  }

  function clearLabelFilter(): void {
    selectedLabelIds.value = []
  }

  let subscription: { unsubscribe: () => void } | null = null

  function subscribe(contextId: string) {
    if (subscription) {
      subscription.unsubscribe()
    }

    const observable = dbLiveQuery(() =>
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
      // Label ids belong to a Space, so a filter from the previous one is
      // meaningless here.
      clearLabelFilter()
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
    // A label deleted on another device must not keep filtering this one.
    const live = new Set(loadedLabels.map((label) => label.id))
    selectedLabelIds.value = selectedLabelIds.value.filter((id) => live.has(id))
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

  /**
   * Recomputes how many content rows use each label.
   *
   * Called when a picker opens rather than on every render: it reads three
   * tables, and the numbers only matter at the moment they are shown.
   */
  async function refreshLabelUsage(): Promise<void> {
    if (!contextsStore.currentContext) {
      labelUsage.value = {}
      return
    }

    const contextId = contextsStore.currentContext.id
    const [notes, tasks, lists] = await Promise.all([
      dbOps.getItemsByContext<Note>('notes', contextId),
      dbOps.getItemsByContext<Task>('tasks', contextId),
      dbOps.getItemsByContext<List>('lists', contextId)
    ])
    labelUsage.value = countLabelUsage([...notes, ...tasks, ...lists])
  }

  return {
    labels,
    labelUsage,
    refreshLabelUsage,
    isLoaded,
    selectedLabelIds,
    isFiltering,
    setLabelFilter,
    toggleLabelFilter,
    clearLabelFilter,
    loadLabels,
    addNewLabel,
    removeLabel
  }
})
