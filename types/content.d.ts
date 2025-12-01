export type Base = {
  id: string
  contextId: string
  createdAt: number
  updatedAt: number
  deletedAt: number | null
  syncedAt: number | null
}

export type Context = Base & {
  slot: number
  name: string
  color: string
}

export type Label = Omit<Base, 'contextId'> & {
  name: string
}

export type List = Base & {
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

export type Note = Base & {
  title: string
  content: string
  preview: string
  favorite: boolean
  labels: string[]
}

export type Task = Base & {
  title: string
  description: string
  progress: 'pending' | 'in-progress' | 'completed'
  completed: boolean
  labels?: string[]
  dueDate?: number
  position?: number
}

export type Content = List | Note | Task

export type Entity = Context | Label | List | Note | Task
