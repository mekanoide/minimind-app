export type Entity = {
  id: string
  contextId: string
  createdAt: number
  updatedAt: number
  deletedAt: number | null
  syncedAt: number | null
}

export type Context = Entity & {
  slot: number
  name: string
  color: string
}

export type Label = Omit<Entity, 'contextId'> & {
  name: string
}

export type List = Entity & {
  title: string
  content: ListItem[]
  preview: string
  favorite: boolean
  labels: string[]
}

export type ListItem = {
  title: string
  description?: string
  checked?: boolean
  position: number
  url?: string
}

export type Note = Entity & {
  title: string
  content: string
  preview: string
  favorite: boolean
  labels: string[]
}

export type Task = Entity & {
  title: string
  description: string
  progress: 'pending' | 'in-progress' | 'completed'
  completed: boolean
  labels?: string[]
  dueDate?: number
  position?: number
}
