import type { SharingSupabaseClient } from './sharing'

/**
 * Minimal Realtime surface the sharing watchers need, so the transport stays
 * injectable and unit-testable without the Supabase client.
 */
export type RealtimeChange = {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE' | string
  new: Record<string, unknown>
  old: Record<string, unknown>
}

type PostgresChangesFilter = {
  event: '*' | 'INSERT' | 'UPDATE' | 'DELETE'
  schema: string
  table: string
  filter?: string
}

export type RealtimeChannel = {
  on: (
    type: 'postgres_changes',
    filter: PostgresChangesFilter,
    callback: (payload: RealtimeChange) => void
  ) => RealtimeChannel
  subscribe: (callback?: (status: string) => void) => RealtimeChannel
}

export type SharingRealtimeClient = {
  channel: (name: string) => RealtimeChannel
  removeChannel: (channel: RealtimeChannel) => unknown
}

/**
 * Supabase returns the existing subscribed channel when a topic is reused, and
 * adding postgres_changes bindings to it throws. Each watcher gets its own
 * topic so the shell and the join page can watch the same table at once.
 */
let channelSequence = 0

function nextChannelName(prefix: string): string {
  channelSequence += 1
  return `${prefix}-${channelSequence}`
}

/**
 * Streams `join_requests` changes the caller is allowed to see: its own request
 * (the invitee) or the requests of the Spaces it owns.
 *
 * RLS filters the stream, so there is no per-Space filter here: one channel
 * serves every Space the account owns, and the pending count is recomputed from
 * the server rather than patched from the payload.
 *
 * Returns a function that removes the channel.
 */
export function watchJoinRequests(
  client: SharingRealtimeClient,
  onChange: (change: RealtimeChange) => void
): () => void {
  const channel = client
    .channel(nextChannelName('minimind-join-requests'))
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'join_requests' },
      onChange
    )
    .subscribe()

  return () => {
    client.removeChannel(channel)
  }
}

/**
 * Streams document changes for the Spaces the caller belongs to. RLS scopes the
 * rows, so one channel covers every shared Space the account can read; the
 * handler re-pulls instead of trusting the payload, because the ciphertext is
 * useless without a pull of the matching update.
 *
 * Returns a function that removes the channel.
 */
export function watchSpaceDocuments(
  client: SharingRealtimeClient,
  onChange: (change: RealtimeChange) => void
): () => void {
  const channel = client
    .channel(nextChannelName('minimind-space-documents'))
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'documents' },
      onChange
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'document_updates' },
      onChange
    )
    .subscribe()

  return () => {
    client.removeChannel(channel)
  }
}

/**
 * Pending requests per Space for the caller. RLS returns the caller's own
 * request and the rows of the Spaces it owns, so the caller must ignore Spaces
 * it does not own when rendering a badge.
 */
/** Member counts per Space for the caller. */
export async function listSpaceMemberCounts(
  client: SharingSupabaseClient
): Promise<Record<string, number>> {
  let rows: Array<{ space_id?: string }>
  try {
    const result = await client.from('space_members').select('space_id')
    if (result.error) return {}
    rows = (result.data ?? []) as Array<{ space_id?: string }>
  } catch {
    return {}
  }

  const counts: Record<string, number> = {}
  for (const row of rows) {
    if (!row.space_id) continue
    counts[row.space_id] = (counts[row.space_id] ?? 0) + 1
  }
  return counts
}

export async function listPendingJoinRequestCounts(
  client: SharingSupabaseClient
): Promise<Record<string, number>> {
  let rows: Array<{ space_id?: string }>
  try {
    const result = await client
      .from('join_requests')
      .select('space_id')
      .eq('status', 'pending')
    if (result.error) return {}
    rows = (result.data ?? []) as Array<{ space_id?: string }>
  } catch {
    return {}
  }

  const counts: Record<string, number> = {}
  for (const row of rows) {
    if (!row.space_id) continue
    counts[row.space_id] = (counts[row.space_id] ?? 0) + 1
  }
  return counts
}
