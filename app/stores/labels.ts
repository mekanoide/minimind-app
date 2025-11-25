import { defineStore } from 'pinia'
import type { Label } from '../../types/content'
import { useContextsStore } from './contexts'

export const useLabelsStore = defineStore('labels', () => {
  const db = useDatabase()
  const contextsStore = useContextsStore()

  const labels = ref<Label[]>([])
  const isLoaded = ref<boolean>(false)

  async function loadLabels() {
    labels.value = [] as Label[]

    if (!contextsStore.currentContext) {
      console.error('No current context')
      return
    }

    try {
      const loadedLabels = await db.getItemsByContext<Label>(
        'labels',
        contextsStore.currentContext.id
      )
      labels.value = loadedLabels
      isLoaded.value = true
    } catch (error) {
      console.error('Error loading labels', error)
    }
  }

  async function addNewLabel(name: string): Promise<Label | null> {
    const normalizedName = name.trim().toLowerCase()

    const existinglabel = labels.value.find(
      (label: Label) => label.name.toLowerCase() === normalizedName
    )
    if (existinglabel) {
      return existinglabel
    }

    const newlabel: Partial<Label> = {
      name: name
    }

    try {
      const createdlabel = await db.addItem('labels', newlabel)
      labels.value.push(createdlabel as Label)
      return createdlabel as Label
    } catch (error) {
      console.error('Error creating note', error)
      return null
    }
  }

  async function removeLabel(id: string) {
    await db.deleteItem('labels', id)
  }

  return {
    labels,
    isLoaded,
    loadLabels,
    addNewLabel,
    removeLabel
  }
})
