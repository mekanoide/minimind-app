export type Base = {
  id: string
  contextSlot: number
  contextId: string
  createdAt: number
  updatedAt: number
  deletedAt: number | null
  syncedAt: number | null
}

export type Priority = 'low' | 'medium' | 'high' | null

export type Progress = 'pending' | 'ready' | 'doing' | 'done'

export type TasksProgressMode = 'list' | 'kanban'

export type Context = Omit<Base, 'contextSlot' | 'contextId'> & {
  slot: number
  name: string
  color: string
  position: number
  tasksProgressMode?: TasksProgressMode
}

export type Label = Base & {
  name: string
}

export type List = Base & {
  title: string
  items: ListItem[]
  preview: string
  favourite: boolean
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
  favourite: boolean
  labels: string[]
}

export type Task = Base & {
  title: string
  description: string
  priority: Priority
  completed: boolean
  labels?: string[]
  dueDate?: number
  position: number
  progress?: Progress | null
}

export type Reference = Omit<Base, 'contextSlot'> & {
  name: string
  description: string
}

export type Content = Context | Label | List | Note | Task | Reference
