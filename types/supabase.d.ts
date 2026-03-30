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
  context_id: string
  created_at: string
  updated_at: string
  synced_at: string
  encrypted_data?: string | null
}

export type RemoteContext = Omit<RemoteBase, 'context_slot'> & {
  slot: number
  name: string | null
  color: string
  position: number
}

export type RemoteLabel = RemoteBase & {
  name: string | null
}

export type RemoteNote = RemoteBase & {
  title: string | null
  content: string | null
  preview: string | null
  favourite: boolean
}

export type RemoteList = RemoteBase & {
  title: string | null
  items: RemoteListItem[] | null
  favourite: boolean
}

export type RemoteListItem = {
  title: string
  description?: string
  checked?: boolean
  position: number
}

export type RemoteTask = RemoteBase & {
  title: string | null
  description: string | null
  completed: boolean
  position: number
  due_date: string
}

export type RemoteEntry = RemoteBase & {
  content: string | null
}

export type RemoteUserKey = {
  id: string
  user_id: string
  wrapped_key: string
  algorithm: string
  key_version: number
  created_at: string
  updated_at: string
}

export type RemoteRecoveryBackup = {
  id: string
  recovery_id: string
  encrypted_seed: string
  algorithm: string
  created_at: string
}

export type RemoteUserSession = {
  id: string
  user_id: string
  device_name: string
  ua_hash: string
  last_active: string
  created_at: string
  revoked_at: string | null
}

export type RemoteChangePayload = {
  table: string
  eventType: string
}

export type RemoteContent =
  | RemoteNote
  | RemoteContext
  | RemoteList
  | RemoteLabel
  | RemoteTask
  | RemoteEntry
