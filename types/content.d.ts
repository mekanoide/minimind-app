export type Base = {
  id: string
  contextId: string
  createdAt: number
  updatedAt: number
  deletedAt: number | null
  syncedAt: number | null
}

/** Legacy v5 task priority, kept for frozen rollback rows and migration. */
export type Priority = 'low' | 'medium' | 'high' | null

export type Context = Omit<Base, 'contextId'> & {
  name: string
  color: string
  position: number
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
  id: string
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
}

export type JournalEntry = Base & {
  content: string
}

export type Reference = Omit<Base, 'contextId'> & {
  name: string
  description: string
}

export type Content =
  | Context
  | Label
  | List
  | Note
  | Task
  | JournalEntry
  | Reference
