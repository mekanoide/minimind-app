import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import * as Y from 'yjs'
import {
  openSpaceBroadcast,
  spaceTopic
} from '../../app/services/space-broadcast'
import type {
  BroadcastChannelHandle,
  BroadcastClient
} from '../../app/services/space-broadcast'

type SentMessage = { event: string; payload: unknown }

class FakeBroadcast implements BroadcastClient {
  channels: Array<{
    name: string
    options?: Record<string, unknown>
    channel: BroadcastChannelHandle
    handlers: Map<string, (message: { payload?: unknown }) => void>
    sent: SentMessage[]
    status?: string
    removed: boolean
  }> = []

  /** Status the channel reports when it subscribes. */
  subscribeStatus: string

  constructor(subscribeStatus = 'SUBSCRIBED') {
    this.subscribeStatus = subscribeStatus
  }

  channel(
    name: string,
    options?: Record<string, unknown>
  ): BroadcastChannelHandle {
    const record = {
      name,
      options,
      handlers: new Map<string, (message: { payload?: unknown }) => void>(),
      sent: [] as SentMessage[],
      status: undefined as string | undefined,
      removed: false,
      channel: undefined as unknown as BroadcastChannelHandle
    }
    const handle: BroadcastChannelHandle = {
      on: (_type, filter, callback) => {
        record.handlers.set(filter.event, callback)
        return handle
      },
      subscribe: (callback) => {
        record.status = this.subscribeStatus
        callback?.(record.status)
        return handle
      },
      send: (message) => {
        if (record.status !== 'SUBSCRIBED') throw new Error('not subscribed')
        record.sent.push({ event: message.event, payload: message.payload })
        return undefined
      }
    }
    record.channel = handle
    this.channels.push(record)
    return handle
  }

  removeChannel(channel: BroadcastChannelHandle): void {
    const record = this.channels.find((entry) => entry.channel === channel)
    if (record) record.removed = true
  }

  emit(index: number, event: string, payload: unknown): void {
    this.channels[index]?.handlers.get(event)?.({ payload })
  }
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

/** Advances the coalescing window and the promise chains it starts. */
const window = () => vi.advanceTimersByTimeAsync(10)

function docWith(text: string): { doc: Y.Doc; update: Uint8Array } {
  const doc = new Y.Doc()
  doc.getText('body').insert(0, text)
  return { doc, update: Y.encodeStateAsUpdate(doc) }
}

describe('openSpaceBroadcast', () => {
  it('joins the private document channel', () => {
    const client = new FakeBroadcast()
    openSpaceBroadcast({
      client,
      spaceId: 'space-1',
      documentId: 'doc-1',
      seal: async () => ({ epoch: 1, blob: 'x' }),
      open: async () => null,
      onRemoteUpdate: () => {},
      onRemotePresence: () => {}
    })

    expect(client.channels).toHaveLength(1)
    expect(client.channels[0]?.name).toBe(spaceTopic('space-1', 'doc-1'))
    expect(client.channels[0]?.name).toBe('space:space-1:doc:doc-1')
    expect(client.channels[0]?.options).toEqual({
      config: { private: true, broadcast: { self: false } }
    })
  })

  it('coalesces a typing burst into one sealed message', async () => {
    const client = new FakeBroadcast()
    const sealedInputs: Uint8Array[] = []
    const broadcast = openSpaceBroadcast({
      client,
      spaceId: 'space-1',
      documentId: 'doc-1',
      throttleMs: 5,
      seal: async (update) => {
        sealedInputs.push(update)
        return { epoch: 1, blob: 'sealed' }
      },
      open: async () => null,
      onRemoteUpdate: () => {},
      onRemotePresence: () => {}
    })

    const first = docWith('hello')
    const second = docWith('world')
    broadcast.sendUpdate(first.update)
    broadcast.sendUpdate(second.update)
    await window()

    expect(sealedInputs).toHaveLength(1)
    expect(client.channels[0]?.sent).toContainEqual({
      event: 'doc-update',
      payload: { epoch: 1, blob: 'sealed' }
    })

    // The merged update carries both edits, so nothing is lost in the window.
    const merged = new Y.Doc()
    Y.applyUpdate(merged, sealedInputs[0]!)
    expect(merged.getText('body').toString()).toContain('hello')
    expect(merged.getText('body').toString()).toContain('world')
    broadcast.close()
  })

  it('applies a remote update after opening its blob', async () => {
    const client = new FakeBroadcast()
    const received: Uint8Array[] = []
    openSpaceBroadcast({
      client,
      spaceId: 'space-1',
      documentId: 'doc-1',
      seal: async () => ({ epoch: 1, blob: 'x' }),
      open: async (epoch, blob) =>
        epoch === 1 && blob === 'opaque' ? new Uint8Array([1, 2, 3]) : null,
      onRemoteUpdate: (update) => received.push(update),
      onRemotePresence: () => {}
    })

    client.emit(0, 'doc-update', { epoch: 1, blob: 'opaque' })
    await window()
    expect(received).toEqual([new Uint8Array([1, 2, 3])])

    // An epoch this device cannot open is dropped, not crashed on.
    client.emit(0, 'doc-update', { epoch: 9, blob: 'opaque' })
    client.emit(0, 'doc-update', 'not an object')
    await window()
    expect(received).toHaveLength(1)
  })

  it('relays presence', async () => {
    const client = new FakeBroadcast()
    const peers: Array<{ alias: string; color: string }> = []
    openSpaceBroadcast({
      client,
      spaceId: 'space-1',
      documentId: 'doc-1',
      seal: async () => ({ epoch: 1, blob: 'x' }),
      open: async () => null,
      onRemoteUpdate: () => {},
      onRemotePresence: (peer) => peers.push({ alias: peer.alias, color: peer.color })
    })

    client.emit(0, 'presence', { alias: 'green owl', color: 'blue' })
    expect(peers).toEqual([{ alias: 'green owl', color: 'blue' }])
  })

  it('flushes presence sooner than updates', async () => {
    const client = new FakeBroadcast()
    const broadcast = openSpaceBroadcast({
      client,
      spaceId: 'space-1',
      documentId: 'doc-1',
      throttleMs: 1000,
      presenceThrottleMs: 100,
      seal: async () => ({ epoch: 1, blob: 'sealed' }),
      open: async () => null,
      onRemoteUpdate: () => {},
      onRemotePresence: () => {}
    })

    broadcast.sendUpdate(docWith('typing').update)
    broadcast.sendPresence({ alias: 'blue fox', color: '#2563eb' })

    await vi.advanceTimersByTimeAsync(120)
    expect(
      client.channels[0]?.sent
        .map((message) => message.event)
        .filter((event) => event !== 'presence-sync')
    ).toEqual(['presence'])

    await vi.advanceTimersByTimeAsync(1000)
    expect(
      client.channels[0]?.sent
        .map((message) => message.event)
        .filter((event) => event !== 'presence-sync')
    ).toEqual(['presence', 'doc-update'])
    broadcast.close()
  })

  it('asks peers for their presence on subscribe and answers a joining peer', async () => {
    const client = new FakeBroadcast()
    const broadcast = openSpaceBroadcast({
      client,
      spaceId: 'space-1',
      documentId: 'doc-1',
      presenceThrottleMs: 100,
      seal: async () => ({ epoch: 1, blob: 'sealed' }),
      open: async () => null,
      onRemoteUpdate: () => {},
      onRemotePresence: () => {}
    })

    // Joining asks the already-open editors to announce themselves.
    expect(client.channels[0]?.sent).toEqual([
      { event: 'presence-sync', payload: {} }
    ])

    broadcast.sendPresence({
      alias: 'blue fox',
      color: '#2563eb',
      awareness: 'bytes'
    })
    await vi.advanceTimersByTimeAsync(120)
    const channel = client.channels[0]!
    channel.sent.length = 0

    // A newly opened document asks us for our presence: answer immediately
    // instead of waiting for the next cursor move.
    client.emit(0, 'presence-sync', {})
    expect(channel.sent).toEqual([
      {
        event: 'presence',
        payload: { alias: 'blue fox', color: '#2563eb', awareness: 'bytes' }
      }
    ])
    broadcast.close()
  })

  it('survives a channel that never subscribes', async () => {
    const client = new FakeBroadcast('CHANNEL_ERROR')
    const statuses: string[] = []
    const broadcast = openSpaceBroadcast({
      client,
      spaceId: 'space-1',
      documentId: 'doc-1',
      throttleMs: 5,
      seal: async () => ({ epoch: 1, blob: 'x' }),
      open: async () => null,
      onRemoteUpdate: () => {},
      onRemotePresence: () => {},
      onStatus: (status) => statuses.push(status)
    })

    // Sending on a dead channel must not throw: the log path still applies.
    broadcast.sendUpdate(docWith('offline edit').update)
    broadcast.sendPresence({ alias: 'blue fox', color: 'red' })
    await window()

    expect(statuses).toEqual(['error'])
    expect(client.channels[0]?.sent).toHaveLength(0)
    broadcast.close()
    expect(client.channels[0]?.removed).toBe(true)
  })
})
