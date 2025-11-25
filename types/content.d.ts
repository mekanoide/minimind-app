export type Context = {
  id: string
  name: string
  color: string
  createdAt: number
  updatedAt: number
  deletedAt: number | null
  syncedAt: number | null
}

export type Label = {
  id: string
  name: string
  contextId: string
  createdAt: number
  updatedAt: number
  deletedAt: number | null
  syncedAt: number | null
}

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

export type Task = {
  id: string
  title: string
  description: string
  contextId: string
  progress: 'pending' | 'in-progress' | 'completed'
  labels?: string[]
  dueDate?: number
  position?: number
  createdAt: number
  updatedAt: number
  deletedAt: number | null
  syncedAt: number | null
}
