import { computed, ref, shallowRef } from 'vue'
import type { Ref } from 'vue'
import * as Y from 'yjs'
import {
  applyAwarenessUpdate,
  Awareness,
  encodeAwarenessUpdate
} from 'y-protocols/awareness'
import type { ProjectedDocument } from '../services/document-projection'
import {
  createDocumentDoc,
  DOCUMENT_BODY_FIELD,
  encodeUpdate,
  openCrdtBlob,
  registerOpenDocument,
  sealCrdtPayload,
  unregisterOpenDocument
} from '../services/document-crdt'
import {
  appendCrdtUpdate,
  catchUpDocumentCrdt
} from '../services/space-content-sync'
import type {
  CatchUpReport,
  SpaceContentContext
} from '../services/space-content-sync'
import {
  COMPACT_AFTER_UPDATES,
  COMPACT_IDLE_MS,
  compactDocumentFromEditor
} from '../services/document-compaction'
import {
  decodePresenceBytes,
  encodePresenceBytes,
  openSpaceBroadcast
} from '../services/space-broadcast'
import type {
  BroadcastClient,
  SpaceBroadcast
} from '../services/space-broadcast'
import { loadSpaceShare } from '../services/space-sharing'
import { presenceColor } from '../utils/presence'
import { useSpaceContentSync } from './useSpaceContentSync'
import { useSpaceSyncStatusStore } from '../stores/spaceSyncStatus'

/**
 * Collaborative editing for one open Document.
 *
 * A Document of a published Space edits a Yjs document: catch up from the
 * encrypted log on open, append every local change, merge remote updates, and
 * bound the log with snapshots. Presence and the live Broadcast channel ride on
 * the same module. A Space that is not published or is locked returns no
 * collaboration and the editor stays on the Markdown projection.
 *
 * The composable owns the Y.Doc, awareness, transport, pending-update queue and
 * compaction timers; the page only calls `setup(loaded)` before mounting the
 * editor and `teardown()` on unmount.
 */
export function useDocumentCollaboration(
  document: Ref<ProjectedDocument | undefined>
) {
  const { contextFor } = useSpaceContentSync()
  const supabase = useSupabaseClient()
  const spaceSync = useSpaceSyncStatusStore()

  const crdtDoc = shallowRef<Y.Doc | null>(null)
  const crdtAwareness = shallowRef<Awareness | null>(null)
  const crdtSeed = ref('')
  const peers = ref<string[]>([])

  let crdtContext: SpaceContentContext | null = null
  let broadcast: SpaceBroadcast | null = null
  let pendingUpdates: Uint8Array[] = []
  let pushTimer: ReturnType<typeof setTimeout> | null = null
  /** Highest server sequence this device appended or read. */
  let lastKnownSeq = 0
  /** Sequence the current snapshot covers: everything up to it is compacted. */
  let lastCompactedSeq = 0
  let updatesSinceCompaction = 0
  let compactTimer: ReturnType<typeof setTimeout> | null = null
  /**
   * The log holds an entry sealed with an epoch this device cannot open. Sealing
   * a snapshot now would cover it with a state that lacks its content and delete
   * it for everyone, so this document is never compacted from here.
   */
  let compactionBlocked = false

  const collab = computed(() =>
    crdtDoc.value
      ? {
          doc: crdtDoc.value,
          field: DOCUMENT_BODY_FIELD,
          awareness: crdtAwareness.value
        }
      : null
  )

  /** Stable colour per alias, so a cursor reads the same on every device. */
  const aliasColor = presenceColor

  function scheduleCrdtPush(): void {
    if (pushTimer) return
    pushTimer = setTimeout(() => {
      pushTimer = null
      void flushCrdtUpdates()
    }, 800)
  }

  /** Merges the queued Yjs updates into one log entry, then bounds the log. */
  async function flushCrdtUpdates(): Promise<void> {
    const current = document.value
    if (!crdtContext || !current || pendingUpdates.length === 0) return
    const context = crdtContext
    const spaceId = current.spaceId
    const documentId = current.id
    const merged = Y.mergeUpdates(pendingUpdates)
    pendingUpdates = []
    try {
      const seq = await appendCrdtUpdate(context, documentId, encodeUpdate(merged))
      if (seq === null) {
        // No key for the current epoch: this device cannot publish or read.
        spaceSync.markUnreadable(spaceId)
        return
      }
      lastKnownSeq = Math.max(lastKnownSeq, seq)
      updatesSinceCompaction++
      if (updatesSinceCompaction >= COMPACT_AFTER_UPDATES) {
        void compactIfNeeded()
      } else {
        scheduleCompaction()
      }
    } catch (cause) {
      console.warn('[sharing] Could not append the CRDT update:', cause)
      spaceSync.setError(spaceId, 'sharing.errors.failed')
    }
  }

  /** Compacts the log once editing has been idle for `COMPACT_IDLE_MS`. */
  function scheduleCompaction(): void {
    if (compactTimer) clearTimeout(compactTimer)
    compactTimer = setTimeout(() => {
      compactTimer = null
      void compactIfNeeded()
    }, COMPACT_IDLE_MS)
  }

  /**
   * Seals the merged body and lets the server drop the entries it covers.
   *
   * Safe against remote updates this device has not seen: the server deletes only
   * entries `<= coveredSeq`, the newer ones stay in the log, and applying a Yjs
   * update twice is a no-op. It is *not* safe over an entry this device cannot
   * open: that content is missing from the `Y.Doc`, so covering it would delete
   * it for the members who can read it.
   */
  async function compactIfNeeded(force = false): Promise<void> {
    const context = crdtContext
    const current = document.value
    const yDoc = crdtDoc.value
    if (!context || !current || !yDoc) return
    if (compactionBlocked) return
    const dek = context.keyring.get(context.epoch)
    if (!dek) return
    if (!force && updatesSinceCompaction === 0) return
    if (lastKnownSeq <= lastCompactedSeq) return

    const coveredSeq = lastKnownSeq
    try {
      const outcome = await compactDocumentFromEditor({
        client: context.client,
        documentId: current.id,
        yDoc,
        dek,
        epoch: context.epoch,
        projection: { content: current.body },
        coveredSeq
      })
      if (outcome === 'compacted' || outcome === 'stale') {
        lastCompactedSeq = coveredSeq
        updatesSinceCompaction = 0
      }
    } catch (cause) {
      // Storage only: the log stays longer and the next pass retries.
      console.warn('[sharing] Could not compact the update log:', cause)
    }
  }

  async function setup(loaded: ProjectedDocument): Promise<void> {
    // Any published Space edits through the Yjs log, including personal Spaces
    // synced across devices. `contextFor` returns null when the Space has no
    // share record yet (not published / locked), leaving the plain editor.
    const context = await contextFor(loaded.spaceId)
    if (!context) return

    const yDoc = createDocumentDoc()
    const report: CatchUpReport = { skipped: 0, maxSeq: 0, snapshotSeq: 0 }
    try {
      const result = await catchUpDocumentCrdt(
        {
          client: context.client,
          documentId: loaded.id,
          keyring: context.keyring,
          yDoc
        },
        report
      )
      lastKnownSeq = report.maxSeq
      lastCompactedSeq = report.snapshotSeq
      if (report.skipped > 0) {
        compactionBlocked = true
        spaceSync.markUnreadable(loaded.spaceId, report.skipped)
      }
      if (result.needsSeed) crdtSeed.value = loaded.body
    } catch (cause) {
      // Offline or the Space is unreadable: keep the plain editor on the
      // projection instead of blocking the Document.
      yDoc.destroy()
      console.warn('[sharing] Could not load the collaborative body:', cause)
      spaceSync.setError(loaded.spaceId, 'sharing.errors.failed')
      return
    }

    // Presence: the alias comes from the Space share record, the colour is
    // derived from it so a cursor reads the same on every device.
    const share = await loadSpaceShare(context.database, loaded.spaceId)
    const alias = share?.alias ?? ''
    const awareness = new Awareness(yDoc)
    awareness.setLocalStateField('user', { name: alias, color: aliasColor(alias) })

    const sealUpdate = async (update: Uint8Array) => {
      const dek = context.keyring.get(context.epoch)
      if (!dek) throw new Error('epoch_key_missing')
      return {
        epoch: context.epoch,
        blob: await sealCrdtPayload(dek, encodeUpdate(update), loaded.id, context.epoch)
      }
    }

    const transport = openSpaceBroadcast({
      client: supabase as unknown as BroadcastClient,
      spaceId: loaded.spaceId,
      documentId: loaded.id,
      seal: sealUpdate,
      open: async (epoch, blob) => {
        const dek = context.keyring.get(epoch)
        if (!dek) return null
        const payload = await openCrdtBlob(dek, blob, loaded.id, epoch)
        return payload ? decodePresenceBytes(payload.y) : null
      },
      onRemoteUpdate: (update) => Y.applyUpdate(yDoc, update, 'remote'),
      onRemotePresence: (peer) => {
        if (!peer.awareness) return
        applyAwarenessUpdate(awareness, decodePresenceBytes(peer.awareness), 'remote')
      },
      onStatus: (status) => {
        if (status === 'subscribed') sendPresence()
      }
    })

    function sendPresence(): void {
      transport.sendPresence({
        alias,
        color: aliasColor(alias),
        awareness: encodePresenceBytes(
          encodeAwarenessUpdate(awareness, [awareness.clientID])
        )
      })
    }

    awareness.on('change', (_changes: unknown, origin: unknown) => {
      peers.value = [...awareness.getStates().entries()]
        .filter(([clientId]) => clientId !== awareness.clientID)
        .map(([, state]) =>
          String((state?.user as { name?: string } | undefined)?.name ?? '')
        )
        .filter(Boolean)
      if (origin !== 'remote') sendPresence()
    })

    yDoc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin === 'remote' || origin === 'remote-snapshot') return
      // Fast path: the other devices see the edit now. Durable path: the log.
      transport.sendUpdate(update)
      pendingUpdates.push(update)
      scheduleCrdtPush()
    })

    crdtContext = context
    crdtDoc.value = yDoc
    crdtAwareness.value = awareness
    broadcast = transport
    // The sync pass feeds this doc while the Document is open.
    registerOpenDocument(loaded.id, yDoc)
    // Announce presence in case the subscribe event fired before this point.
    sendPresence()
  }

  function teardown(): void {
    if (pushTimer) {
      clearTimeout(pushTimer)
      pushTimer = null
    }
    if (compactTimer) {
      clearTimeout(compactTimer)
      compactTimer = null
    }
    void flushCrdtUpdates()
    broadcast?.close()
    broadcast = null
    crdtAwareness.value?.destroy()
    crdtAwareness.value = null
    if (document.value) {
      unregisterOpenDocument(document.value.id, crdtDoc.value ?? undefined)
    }
    // Compact the log this session wrote, before the Y.Doc goes: the state is
    // encoded synchronously, the seal and the RPC finish on their own.
    void compactIfNeeded(true)
    crdtDoc.value?.destroy()
    crdtDoc.value = null
    crdtContext = null
  }

  return {
    collab,
    seed: crdtSeed,
    peers,
    setup,
    teardown
  }
}
