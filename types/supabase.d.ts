export type Database = {
  public: {
    Tables: {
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
  created_at: string
  updated_at: string
  synced_At: string
}

export type RemoteContext = RemoteBase & {
  slot: number
  name: string
  color: string
}

export type RemoteLabel = RemoteBase & {
  name: string
}

export type RemoteNote = RemoteBase & {
  title: string
  content: string
}

export type RemoteList = RemoteBase & {
  title: string
  content: string
}

export type RemoteTask = RemoteBase & {
  title: string
  description: string
  progress: 'pending' | 'in-progress' | 'completed'
  completed: boolean
}

export type RemoteEntity =
  | RemoteNote
  | RemoteContext
  | RemoteList
  | RemoteLabel
  | RemoteTask
