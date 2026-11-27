import { defineStore } from 'pinia'
import type { DocumentSummary, Label } from '../../types/v6'
import { useSpacesStore } from './spaces'
import { db } from '../services/db'
import { dbLiveQuery } from '../services/dbLiveQuery'
import type { DbLiveQuerySubscription } from '../services/dbLiveQuery'
import { tryCatch } from '../utils/result'
import { countLabelUsage } from '../utils/labelUsage'

/**
 * Labels of the Active Space. Reads and writes `space_labels`; the frozen v5
 * `labels` table is only the rollback copy.
 */
export const useLabelsStore = defineStore('labels', () => {
  const spacesStore = useSpacesStore()

  const labels = ref<Label[]>([])
  const isLoaded = ref<boolean>(false)

  /** labelId -> how many Documents reference it in this Space. */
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

  function toggleLabelFilter(id: string): void {
    selectedLabelIds.value = selectedLabelIds.value.includes(id)
      ? selectedLabelIds.value.filter((existing) => existing !== id)
      : [...selectedLabelIds.value, id]
  }

  function clearLabelFilter(): void {
    selectedLabelIds.value = []
  }

  let subscription: DbLiveQuerySubscription | null = null
  let generation = 0

  function subscribe(spaceId: string) {
    subscription?.unsubscribe()
    const current = ++generation

    subscription = dbLiveQuery(async () => {
      const rows = await db.space_labels.where('spaceId').equals(spaceId).toArray()
      return rows
        .filter((label) => label.deletedAt === null)
        .sort((a, b) => a.createdAt - b.createdAt)
    }).subscribe((rows) => {
      if (current !== generation) return
      labels.value = rows
      // A label deleted on another device must not keep filtering this one.
      const live = new Set(rows.map((label) => label.id))
      selectedLabelIds.value = selectedLabelIds.value.filter((id) => live.has(id))
    })
  }

  watch(
    () => spacesStore.currentSpace?.id,
    (spaceId) => {
      // Label ids belong to a Space, so a filter from the previous one is
      // meaningless here.
      clearLabelFilter()
      if (spaceId !== undefined) {
        subscribe(spaceId)
      } else {
        subscription?.unsubscribe()
        subscription = null
        labels.value = []
      }
    },
    { immediate: true }
  )

  async function loadLabels(): Promise<void> {
    labels.value = []
    const spaceId = spacesStore.currentSpace?.id
    if (!spaceId) return

    const loaded = await db.space_labels.where('spaceId').equals(spaceId).toArray()
    labels.value = loaded.filter((label) => label.deletedAt === null)
    const live = new Set(labels.value.map((label) => label.id))
    selectedLabelIds.value = selectedLabelIds.value.filter((id) => live.has(id))
    isLoaded.value = true
  }

  /**
   * Creates a new label or returns the existing one when the name matches.
   */
  async function addNewLabel(name: string): Promise<Label | null> {
    const normalizedName = name.trim().toLowerCase().slice(0, 128)
    if (!normalizedName) return null

    const existingLabel = labels.value.find(
      (label) => label.name.toLowerCase() === normalizedName
    )
    if (existingLabel) return existingLabel

    const spaceId = spacesStore.currentSpace?.id
    if (!spaceId) return null
    if (spacesStore.isCurrentSpaceReadOnly) return null

    const now = Date.now()
    const label: Label = {
      id: crypto.randomUUID(),
      spaceId,
      name: normalizedName,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      syncedAt: null
    }

    const result = await tryCatch(() => db.space_labels.put(label))
    if (!result.ok) {
      console.error('Failed to add label:', result.error)
      return null
    }
    return label
  }

  /**
   * Renames a label. Documents reference the id, so the name is the only thing
   * that changes and the sync channel republishes the row.
   */
  async function renameLabel(id: string, name: string): Promise<Label | null> {
    const normalizedName = name.trim().toLowerCase().slice(0, 128)
    if (!normalizedName) return null
    if (spacesStore.isCurrentSpaceReadOnly) return null

    const current = labels.value.find((label) => label.id === id)
    if (!current) return null
    if (current.name === normalizedName) return current
    // Two labels with the same name are indistinguishable in the filter.
    if (
      labels.value.some(
        (label) => label.id !== id && label.name.toLowerCase() === normalizedName
      )
    ) {
      return null
    }

    const updatedAt = Date.now()
    const result = await tryCatch(() =>
      db.space_labels.update(id, { name: normalizedName, updatedAt })
    )
    if (!result.ok) {
      console.error('Failed to rename label:', result.error)
      return null
    }

    const renamed: Label = { ...current, name: normalizedName, updatedAt }
    labels.value = labels.value.map((label) => (label.id === id ? renamed : label))
    return renamed
  }

  /**
   * Removes a label by ID. The soft delete is what the Space label channel
   * publishes, so the other devices drop it too.
   */
  async function removeLabel(id: string): Promise<void> {
    if (spacesStore.isCurrentSpaceReadOnly) return
    const result = await tryCatch(() =>
      db.space_labels.update(id, { deletedAt: Date.now(), updatedAt: Date.now() })
    )
    if (!result.ok) {
      console.error('Failed to remove label:', result.error)
      return
    }
    labels.value = labels.value.filter((label) => label.id !== id)
  }

  /**
   * Undoes a soft delete. The updated row is what the Space label channel
   * republishes, so the label comes back on every device.
   */
  async function restoreLabel(id: string): Promise<void> {
    if (spacesStore.isCurrentSpaceReadOnly) return
    const result = await tryCatch(() =>
      db.space_labels.update(id, { deletedAt: null, updatedAt: Date.now() })
    )
    if (!result.ok) {
      console.error('Failed to restore label:', result.error)
    }
  }

  /**
   * Recomputes how many Documents use each label. Called when a picker opens,
   * not on every render.
   */
  async function refreshLabelUsage(): Promise<void> {
    const spaceId = spacesStore.currentSpace?.id
    if (!spaceId) {
      labelUsage.value = {}
      return
    }

    const documents = (await db.documents.where('spaceId').equals(spaceId).toArray())
      .filter((document: DocumentSummary) => document.deletedAt === null)
    labelUsage.value = countLabelUsage(documents)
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
    renameLabel,
    removeLabel,
    restoreLabel
  }
})
