import { describe, it, expect } from 'vite-plus/test'
import {
  listPendingJoinRequestCounts,
  listSpaceMemberCounts,
  watchJoinRequests,
  watchSpaceDocuments
} from '../../app/services/sharing-realtime'
import type {
  RealtimeChange,
  RealtimeChannel,
  SharingRealtimeClient
} from '../../app/services/sharing-realtime'
import { FakeSharingSupabase } from '../helpers/fakeSharingSupabase'

/**
 * Records the channel the watcher opens and can emit payloads through it, the
 * same way Supabase Realtime calls the handler.
 */
class FakeRealtimeClient implements SharingRealtimeClient {
  channels: Array<{
    name: string
    channel: RealtimeChannel
    filters: Array<{ event: string; table?: string }>
    status?: string
    handler?: (payload: RealtimeChange) => void
    removed: boolean
  }> = []

  channel(name: string): RealtimeChannel {
    const record = {
      name,
      filters: [] as Array<{ event: string; table?: string }>,
      status: undefined as string | undefined,
      handler: undefined as ((payload: RealtimeChange) => void) | undefined,
      removed: false,
      channel: undefined as unknown as RealtimeChannel
    }
    const channel: RealtimeChannel = {
      on: (_type, filter, callback) => {
        record.filters.push({ event: filter.event, table: filter.table })
        record.handler = callback
        return channel
      },
      subscribe: (callback) => {
        record.status = 'SUBSCRIBED'
        callback?.('SUBSCRIBED')
        return channel
      }
    }
    record.channel = channel
    this.channels.push(record)
    return channel
  }

  removeChannel(channel: RealtimeChannel): void {
    const record = this.channels.find((entry) => entry.channel === channel)
    if (record) record.removed = true
  }

  emit(index: number, payload: RealtimeChange): void {
    this.channels[index]?.handler?.(payload)
  }
}

describe('watchJoinRequests', () => {
  it('subscribes to join_requests once and forwards every change', () => {
    const client = new FakeRealtimeClient()
    const seen: RealtimeChange[] = []

    watchJoinRequests(client, (change) => seen.push(change))

    expect(client.channels).toHaveLength(1)
    expect(client.channels[0]?.name).toMatch(/^minimind-join-requests-\d+$/)
    expect(client.channels[0]?.filters).toEqual([
      { event: '*', table: 'join_requests' }
    ])
    expect(client.channels[0]?.status).toBe('SUBSCRIBED')

    client.emit(0, {
      eventType: 'UPDATE',
      new: { id: 'req-1', status: 'approved' },
      old: { id: 'req-1', status: 'pending' }
    })
    expect(seen).toEqual([
      {
        eventType: 'UPDATE',
        new: { id: 'req-1', status: 'approved' },
        old: { id: 'req-1', status: 'pending' }
      }
    ])
  })

  it('removes the channel when unsubscribed', () => {
    const client = new FakeRealtimeClient()

    const stop = watchJoinRequests(client, () => {})
    stop()

    expect(client.channels[0]?.removed).toBe(true)
  })

  it('opens a distinct channel per watcher so the shell and join page can coexist', () => {
    const client = new FakeRealtimeClient()

    const stopShell = watchJoinRequests(client, () => {})
    const stopJoin = watchJoinRequests(client, () => {})

    expect(client.channels).toHaveLength(2)
    expect(client.channels[0]?.name).not.toBe(client.channels[1]?.name)

    stopJoin()
    expect(client.channels[0]?.removed).toBe(false)
    expect(client.channels[1]?.removed).toBe(true)
    stopShell()
  })
})

describe('watchSpaceDocuments', () => {
  it('subscribes to the document tables with one channel', () => {
    const client = new FakeRealtimeClient()

    const stop = watchSpaceDocuments(client, () => {})

    expect(client.channels).toHaveLength(1)
    expect(client.channels[0]?.name).toMatch(/^minimind-space-documents-\d+$/)
    expect(client.channels[0]?.filters).toEqual([
      { event: '*', table: 'documents' },
      { event: '*', table: 'document_updates' }
    ])

    stop()
    expect(client.channels[0]?.removed).toBe(true)
  })
})

describe('listSpaceMemberCounts', () => {
  it('counts members per Space', async () => {
    const fake = new FakeSharingSupabase()
    const rows = [
      { membership_id: 'm-1', space_id: 'space-1' },
      { membership_id: 'm-2', space_id: 'space-1' },
      { membership_id: 'm-3', space_id: 'space-2' }
    ]
    for (const row of rows) {
      await fake.from('space_members').upsert(row, { onConflict: 'membership_id' })
    }

    expect(await listSpaceMemberCounts(fake)).toEqual({
      'space-1': 2,
      'space-2': 1
    })
  })

  it('returns no counts when the read fails', async () => {
    const client = new FakeSharingSupabase()
    client.from = () => {
      throw new Error('offline')
    }

    expect(await listSpaceMemberCounts(client)).toEqual({})
  })
})

describe('listPendingJoinRequestCounts', () => {
  it('counts only pending requests, per Space', async () => {
    const fake = new FakeSharingSupabase()
    const rows = [
      { id: 'req-1', space_id: 'space-1', status: 'pending' },
      { id: 'req-2', space_id: 'space-1', status: 'pending' },
      { id: 'req-3', space_id: 'space-2', status: 'pending' },
      { id: 'req-4', space_id: 'space-2', status: 'approved' },
      { id: 'req-5', space_id: 'space-2', status: 'rejected' }
    ]
    for (const row of rows) {
      await fake.from('join_requests').upsert(row, { onConflict: 'id' })
    }

    expect(await listPendingJoinRequestCounts(fake)).toEqual({
      'space-1': 2,
      'space-2': 1
    })
  })

  it('returns no counts when the read fails', async () => {
    const client = new FakeSharingSupabase()
    client.from = () => {
      throw new Error('offline')
    }

    expect(await listPendingJoinRequestCounts(client)).toEqual({})
  })
})
