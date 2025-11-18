export type List = {
  id: string
  title: string
  content: ListItem[]
  preview: string
  contextId: string
  favorite: boolean
  labels: string[]
  createdAt: number
  updatedAt: number
  deletedAt: number | null
  syncedAt: number | null
}

export type ListItem = {
  title: string
  description?: string
  checked?: boolean
  position: number
  url?: string
}
