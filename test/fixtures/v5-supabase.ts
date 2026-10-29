import type {
  RemoteContext,
  RemoteEntry,
  RemoteLabel,
  RemoteList,
  RemoteNote,
  RemoteRecoveryBackup,
  RemoteTask,
  RemoteUserKey
} from '../../types/supabase'

/**
 * Deterministic v5 Supabase rows for the synced-migration tests. They mirror
 * the real remote shape (snake_case columns plus the opaque `encrypted_data`
 * payload) so the client mapper can consume them in integration tests.
 */

const USER_ID = 'user-1'
const CIPHERTEXT = 'v5-iv.v5-ciphertext'
const CREATED_AT = '2026-01-01T00:00:00.000Z'
const UPDATED_AT = '2026-01-02T00:00:00.000Z'
const SYNCED_AT = '2026-01-02T00:00:00.000Z'

function base(id: string) {
  return {
    id,
    user_id: USER_ID,
    created_at: CREATED_AT,
    updated_at: UPDATED_AT,
    synced_at: SYNCED_AT,
    encrypted_data: CIPHERTEXT
  }
}

const contexts: RemoteContext[] = [
  { ...base('ctx-life'), name: null, color: '#22c55e', position: 0 },
  { ...base('ctx-work'), name: null, color: '#3b82f6', position: 1 }
]

const labels: RemoteLabel[] = [
  { ...base('lbl-focus'), context_id: 'ctx-work', name: null }
]

const notes: RemoteNote[] = [
  {
    ...base('note-welcome'),
    context_id: 'ctx-life',
    title: null,
    content: null,
    preview: null,
    favourite: true
  },
  {
    ...base('note-remote-only'),
    context_id: 'ctx-life',
    title: null,
    content: null,
    preview: null,
    favourite: false
  }
]

const tasks: RemoteTask[] = [
  {
    ...base('task-plan'),
    context_id: 'ctx-work',
    title: null,
    description: null,
    completed: false,
    priority: 'high',
    position: 0,
    due_date: '2026-01-03T00:00:00.000Z'
  }
]

const lists: RemoteList[] = [
  {
    ...base('list-groceries'),
    context_id: 'ctx-life',
    title: null,
    items: null,
    favourite: false
  }
]

const entries: RemoteEntry[] = [
  { ...base('entry-today'), context_id: 'ctx-life', content: null }
]

const userKeys: RemoteUserKey[] = [
  {
    id: 'key-1',
    user_id: USER_ID,
    wrapped_key: 'salt.wrapped-dek',
    algorithm: 'AES-KW',
    key_version: 1,
    created_at: CREATED_AT,
    updated_at: UPDATED_AT
  }
]

const recoveryBackups: RemoteRecoveryBackup[] = [
  {
    id: 'recovery-row-1',
    recovery_id: 'recovery-1',
    encrypted_seed: 'salt.iv.ciphertext',
    algorithm: 'PBKDF2-AES-GCM',
    created_at: CREATED_AT
  }
]

export const v5SupabaseRows = {
  contexts,
  labels,
  notes,
  tasks,
  lists,
  entries,
  userKeys,
  recoveryBackups
}
