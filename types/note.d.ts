export type Note = {
  id: string
  title: string
  content: string
  preview: string
  contextId: string
  favorite: boolean
  labels: string[]
  createdAt: number
  updatedAt: number
  deletedAt: number | null
  syncedAt: number | null
}
