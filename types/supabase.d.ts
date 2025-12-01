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

export type RemoteEntity = {
  id: string
  user_id: string
  created_at: string
  updated_at: string
  synced_At: string
}

export type RemoteContext = RemoteEntity & {
  slot: number
  name: string
  color: string
}

export type RemoteLabel = RemoteEntity & {
  name: string
}

export type RemoteNote = RemoteEntity & {
  title: string
  content: string
}

export type RemoteList = RemoteEntity & {
  title: string
  content: string
}

export type RemoteTask = RemoteEntity & {
  title: string
  description: string
  progress: 'pending' | 'in-progress' | 'completed'
  completed: boolean
}

export type RemoteSyncableEntity =
  | RemoteNote
  | RemoteContext
  | RemoteList
  | RemoteLabel
  | RemoteTask
