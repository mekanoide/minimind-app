import * as Y from 'yjs'
import { arrayBufferToBase64, base64ToArrayBuffer } from '../utils/crypto'

/**
 * Live transport for a shared document (ADR-0005, research 02).
 *
 * A private Broadcast channel per document — `space:<spaceId>:doc:<documentId>`
 * — carries Yjs updates (sealed with the Space DEK, one message per window) and
 * presence (awareness, plaintext: it is ephemeral metadata, not content).
 * Realtime authorizes the channel through `public.space_topic_allowed`.
 *
 * Broadcast is ephemeral, so this is the fast path only: the encrypted log stays
 * the source of truth and the sync pass covers whatever the channel drops. A
 * channel that never subscribes (older server, offline) simply leaves the caller
 * on the log path.
 */

type BroadcastMessage = { payload?: unknown }

export type BroadcastChannelHandle = {
  on: (
    type: 'broadcast',
    filter: { event: string },
    callback: (message: BroadcastMessage) => void
  ) => BroadcastChannelHandle
  subscribe: (callback?: (status: string) => void) => BroadcastChannelHandle
  send: (message: {
    type: 'broadcast'
    event: string
    payload: unknown
  }) => unknown
}

/** Minimal Realtime surface, injectable for tests. */
export type BroadcastClient = {
  channel: (name: string, options?: Record<string, unknown>) => BroadcastChannelHandle
  removeChannel: (channel: BroadcastChannelHandle) => unknown
}

export type PresencePeer = {
  alias: string
  color: string
  /** base64 y-protocols awareness update. */
  awareness?: string
}

export type SpaceBroadcastContext = {
  client: BroadcastClient
  spaceId: string
  documentId: string
  /** Seals one Yjs update for the wire; the epoch lets the receiver pick a key. */
  seal: (update: Uint8Array) => Promise<{ epoch: number; blob: string }>
  /** Opens a wire blob; null when this device cannot read that epoch. */
  open: (epoch: number, blob: string) => Promise<Uint8Array | null>
  onRemoteUpdate: (update: Uint8Array) => void
  onRemotePresence: (peer: PresencePeer) => void
  onStatus?: (status: 'subscribed' | 'error') => void
  /**
   * Coalescing window for updates in ms. The design budget is one message per
   * second per client (ticket 12), so a typing burst leaves as one merged
   * update.
   */
  throttleMs?: number
  /**
   * Coalescing window for presence in ms. Deliberately shorter than the update
   * budget: an awareness payload is a few bytes of ephemeral metadata, and a
   * caret that moves once per second reads as broken.
   */
  presenceThrottleMs?: number
}

export type SpaceBroadcast = {
  /** Queues a local update; it leaves merged with the others in the window. */
  sendUpdate: (update: Uint8Array) => void
  sendPresence: (peer: PresencePeer) => void
  close: () => void
}

const UPDATE_EVENT = 'doc-update'
const PRESENCE_EVENT = 'presence'
const PRESENCE_SYNC_EVENT = 'presence-sync'

export function spaceTopic(spaceId: string, documentId: string): string {
  return `space:${spaceId}:doc:${documentId}`
}

export function openSpaceBroadcast(
  ctx: SpaceBroadcastContext
): SpaceBroadcast {
  const throttleMs = ctx.throttleMs ?? 1000
  const presenceThrottleMs = ctx.presenceThrottleMs ?? 250

  let queuedUpdates: Uint8Array[] = []
  let queuedPresence: PresencePeer | null = null
  /** Last presence this client announced, re-sent to peers that join later. */
  let latestPresence: PresencePeer | null = null
  let updateTimer: ReturnType<typeof setTimeout> | null = null
  let presenceTimer: ReturnType<typeof setTimeout> | null = null
  let sealed = false

  const channel = ctx.client.channel(spaceTopic(ctx.spaceId, ctx.documentId), {
    config: { private: true, broadcast: { self: false } }
  })

  channel
    .on('broadcast', { event: UPDATE_EVENT }, (message) => {
      const payload = message.payload
      if (!payload || typeof payload !== 'object') return
      const { epoch, blob } = payload as { epoch?: unknown; blob?: unknown }
      if (typeof epoch !== 'number' || typeof blob !== 'string') return
      void (async () => {
        try {
          const update = await ctx.open(epoch, blob)
          if (update) ctx.onRemoteUpdate(update)
        } catch (cause) {
          console.warn('[sharing] Could not open a broadcast update:', cause)
        }
      })()
    })
    .on('broadcast', { event: PRESENCE_EVENT }, (message) => {
      const payload = message.payload
      if (!payload || typeof payload !== 'object') return
      const peer = payload as { alias?: unknown; color?: unknown; awareness?: unknown }
      if (typeof peer.alias !== 'string') return
      ctx.onRemotePresence({
        alias: peer.alias,
        color: typeof peer.color === 'string' ? peer.color : '',
        ...(typeof peer.awareness === 'string'
          ? { awareness: peer.awareness }
          : {})
      })
    })
    .on('broadcast', { event: PRESENCE_SYNC_EVENT }, () => {
      // A peer just joined the document: answer with our current presence so
      // it does not have to wait for our next cursor move to see us.
      if (!latestPresence) return
      try {
        channel.send({
          type: 'broadcast',
          event: PRESENCE_EVENT,
          payload: latestPresence
        })
      } catch (cause) {
        console.warn('[sharing] Could not answer the presence sync:', cause)
      }
    })
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        try {
          channel.send({
            type: 'broadcast',
            event: PRESENCE_SYNC_EVENT,
            payload: {}
          })
        } catch (cause) {
          console.warn('[sharing] Could not ask for presence:', cause)
        }
        if (latestPresence) {
          try {
            channel.send({
              type: 'broadcast',
              event: PRESENCE_EVENT,
              payload: latestPresence
            })
          } catch (cause) {
            console.warn('[sharing] Could not announce presence:', cause)
          }
        }
        ctx.onStatus?.('subscribed')
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        // The log path keeps the document correct; just say so.
        console.warn(`[sharing] Broadcast ${status}; live updates are off`)
        ctx.onStatus?.('error')
      }
    })

  async function flushUpdates(): Promise<void> {
    updateTimer = null
    if (queuedUpdates.length === 0) return
    if (sealed) {
      // A seal is still in flight: keep the queued batch instead of dropping
      // it silently when the throttle window fires again.
      updateTimer = setTimeout(() => void flushUpdates(), throttleMs)
      return
    }
    const batch = queuedUpdates
    queuedUpdates = []
    sealed = true
    try {
      const merged = batch.length === 1 ? batch[0]! : Y.mergeUpdates(batch)
      const envelope = await ctx.seal(merged)
      channel.send({
        type: 'broadcast',
        event: UPDATE_EVENT,
        payload: envelope
      })
    } catch (cause) {
      console.warn('[sharing] Could not broadcast an update:', cause)
    } finally {
      sealed = false
    }
  }

  function sendPresence(peer: PresencePeer): void {
    try {
      channel.send({ type: 'broadcast', event: PRESENCE_EVENT, payload: peer })
    } catch (cause) {
      console.warn('[sharing] Could not broadcast presence:', cause)
    }
  }

  function flushPresence(): void {
    presenceTimer = null
    const peer = queuedPresence
    queuedPresence = null
    if (!peer) return
    sendPresence(peer)
  }

  return {
    sendUpdate(update: Uint8Array) {
      queuedUpdates.push(update)
      if (updateTimer) return
      updateTimer = setTimeout(() => void flushUpdates(), throttleMs)
    },
    sendPresence(peer: PresencePeer) {
      // Only the latest state matters; presence is not a log.
      latestPresence = peer
      queuedPresence = peer
      if (presenceTimer) return
      presenceTimer = setTimeout(flushPresence, presenceThrottleMs)
    },
    close() {
      if (updateTimer) {
        clearTimeout(updateTimer)
        updateTimer = null
      }
      if (presenceTimer) {
        clearTimeout(presenceTimer)
        presenceTimer = null
      }
      queuedUpdates = []
      queuedPresence = null
      ctx.client.removeChannel(channel)
    }
  }
}

/** Base64 helpers for awareness payloads, so callers do not import lib0. */
export function encodePresenceBytes(bytes: Uint8Array): string {
  return arrayBufferToBase64(bytes)
}

export function decodePresenceBytes(value: string): Uint8Array {
  return new Uint8Array(base64ToArrayBuffer(value))
}
