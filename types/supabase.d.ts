export type Database = {
  public: {
    Tables: {
      contexts: {
        Row: {
          id: string
          user_id: string
          slot: number
          name: string
          color: string
          position: number
          created_at: string
          updated_at: string
          synced_at: string
        }
        Insert: {
          id?: string
          slot: number
          name: string
          color: string
          position: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          slot?: number
          name?: string
          color?: string
          position?: number
          created_at?: string
          updated_at?: string
        }
      }
      notes: {
        Row: {
          id: string
          user_id: string
          title: string
          content: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          title: string
          content: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          title?: string
          content?: string
          created_at?: string
          updated_at?: string
        }
      }
    }
  }
}

export type RemoteBase = {
  id: string
  user_id: string
  context_slot: number
  created_at: string
  updated_at: string
  synced_at: string
}

export type RemoteContext = Omit<RemoteBase, 'context_slot'> & {
  slot: number
  name: string
  color: string
  position: number
}

export type RemoteLabel = Omit<RemoteBase, 'context_slot'> & {
  name: string
}

export type RemoteNote = RemoteBase & {
  title: string
  content: string
  preview: string
  favourite: boolean
}

export type RemoteList = RemoteBase & {
  title: string
  items: RemoteListItem[]
  favourite: boolean
}

export type RemoteListItem = {
  title: string
  description?: string
  checked?: boolean
  position: number
}

export type RemoteTask = RemoteBase & {
  title: string
  description: string
  progress: 'pending' | 'in-progress' | 'completed'
  completed: boolean
  due_date: string
  favourite: boolean
}

export type RemoteChangePayload = {
  table: string
  eventType: string
}

export type RemoteContent = RemoteNote | RemoteList | RemoteTask

export type RemoteEntity =
  | RemoteNote
  | RemoteContext
  | RemoteList
  | RemoteLabel
  | RemoteTask
