<script setup lang="ts">
import { watchDebounced } from '@vueuse/core'
import * as Y from 'yjs'
import { applyAwarenessUpdate, Awareness, encodeAwarenessUpdate } from 'y-protocols/awareness'
import { useDocumentsStore } from '../../stores/documents'
import type { ProjectedDocument } from '../../services/document-projection'
import {
  encodeUpdate,
  createDocumentDoc,
  DOCUMENT_BODY_FIELD,
  openCrdtBlob,
  registerOpenDocument,
  sealCrdtPayload,
  unregisterOpenDocument
} from '../../services/document-crdt'
import { appendCrdtUpdate, catchUpDocumentCrdt } from '../../services/space-content-sync'
import type { CatchUpReport, SpaceContentContext } from '../../services/space-content-sync'
import {
  COMPACT_AFTER_UPDATES,
  COMPACT_IDLE_MS,
  compactDocumentFromEditor
} from '../../services/document-compaction'
import { useSpaceSyncStatusStore } from '../../stores/spaceSyncStatus'
import { useSpaceContentSync } from '../../composables/useSpaceContentSync'
import {
  decodePresenceBytes,
  encodePresenceBytes,
  openSpaceBroadcast
} from '../../services/space-broadcast'
import type { BroadcastClient, SpaceBroadcast } from '../../services/space-broadcast'
import { loadSpaceShare } from '../../services/space-sharing'
import { DOCUMENT_TYPE_ROUTES } from '../../utils/document-views'
import { presenceColor } from '../../utils/presence'
import { JOURNAL_ENTRY_MAX_LENGTH } from '../../constants/journal'

definePageMeta({
  layout: 'document'
})

const route = useRoute()
const documentsStore = useDocumentsStore()
const spacesStore = useSpacesStore()

const { t } = useI18n()
const searchStore = useSearchStore()

const doc = ref<ProjectedDocument>()
const isInitialLoad = ref<boolean>(true)

/**
 * A Document of a published Space edits a Yjs document: catch up from the
 * encrypted log on open, append every local change, and let the editor render
 * the merged body. Personal Spaces are published too (ticket 08 phase 1), so
 * every Space with a share record edits through the v6 log; a Space that is not
 * published yet (locked device, publication pending) edits locally and the
 * next sync pass pushes it.
 */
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
  const current = doc.value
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
  const current = doc.value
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

async function setupCrdt(loaded: ProjectedDocument): Promise<void> {
  if (!loaded.sourceTable) return
  if (!spacesStore.isSpaceShared(loaded.spaceId)) return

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
      awareness: encodePresenceBytes(encodeAwarenessUpdate(awareness, [awareness.clientID]))
    })
  }

  awareness.on('change', (_changes: unknown, origin: unknown) => {
    peers.value = [...awareness.getStates().entries()]
      .filter(([clientId]) => clientId !== awareness.clientID)
      .map(([, state]) => String((state?.user as { name?: string } | undefined)?.name ?? ''))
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

const menuItems = computed(() => [
  {
    label: doc.value?.favourite ? t('remove_from_favourites') : t('add_to_favourites'),
    icon: 'i-iconoven-star',
    onClick: handleToggleFavourite
  },
  { type: 'separator' },
  {
    label: t('notes.export'),
    icon: 'i-iconoven-download',
    onClick: handleExport
  },
  {
    label: t('notes.delete'),
    icon: 'i-iconoven-trash',
    onClick: handleDelete
  }
])

async function handleToggleFavourite() {
  if (!doc.value) return
  await documentsStore.toggleFavourite(doc.value.id)
}

/** Only tasks carry status, priority and due date. */
async function handleProgress(
  changes: Partial<Pick<ProjectedDocument, 'status' | 'priority' | 'due'>>
) {
  if (!doc.value) return
  const updated = await documentsStore.updateDocument(doc.value.id, changes)
  if (!updated) return
  doc.value.status = updated.status
  doc.value.priority = updated.priority
  doc.value.due = updated.due
}

function handleExport() {
  if (!doc.value) return

  const blob = new Blob([doc.value.body], { type: 'text/markdown' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${doc.value.title || 'document'}.md`
  a.click()
  URL.revokeObjectURL(url)
}

async function handleUpdateDocument() {
  const current = doc.value
  if (!current) return

  await documentsStore.updateDocument(current.id, {
    title: current.title,
    body: current.body,
    labels: current.labels
  })
}

onMounted(async () => {
  const documentId = route.params.id as string
  const loaded = await documentsStore.getById(documentId)
  if (loaded) {
    loaded.labels = loaded.labels ?? []
    // Resolve the collaborative body before the editor mounts, so it binds to
    // the Y.Doc on its first render instead of the Markdown projection.
    await setupCrdt(loaded)
  }
  doc.value = loaded ?? undefined
})

onBeforeUnmount(() => {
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
  if (doc.value) unregisterOpenDocument(doc.value.id, crdtDoc.value ?? undefined)
  // Compact the log this session wrote, before the Y.Doc goes: the state is
  // encoded synchronously, the seal and the RPC finish on their own.
  void compactIfNeeded(true)
  crdtDoc.value?.destroy()
  crdtDoc.value = null
})

function handleBack() {
  navigateTo(doc.value ? DOCUMENT_TYPE_ROUTES[doc.value.type] : DOCUMENT_TYPE_ROUTES.document)
}

/**
 * Soft-deletes a Document and offers an undo. The row stays in place as the
 * local rollback copy.
 */
async function handleDelete() {
  const current = doc.value
  if (!current) return

  await documentsStore.removeDocument(current.id)
  navigateTo('/')

  const toast = useToast()
  const toastInstance = toast.add({
    title: t('notes.deleted'),
    icon: 'i-iconoven-trash',
    duration: 5000,
    actions: [
      {
        label: t('undo'),
        size: 'md',
        onClick: async () => {
          await documentsStore.restoreDocument(current.id)
          toast.remove(toastInstance.id)
        }
      }
    ]
  })
}

// Persist title, body and labels after the user stops typing.
watchDebounced(
  doc,
  () => {
    if (isInitialLoad.value) {
      isInitialLoad.value = false
      return
    }
    handleUpdateDocument()
  },
  {
    deep: true,
    debounce: 500
  }
)
</script>

<template>
  <article>
    <Transition name="slide-up">
      <DocumentHeader v-if="!searchStore.isOpen">
        <template #left>
          <UButton
            variant="ghost"
            icon="i-iconoven-arrow-left"
            size="lg"
            :ui="{ base: 'text-current hover:bg-white/20' }"
            :aria-label="$t('back')"
            @click="handleBack"
          />
          <UiEditableText
            v-if="doc"
            v-model="doc.title"
            class="flex-1 font-bold"
            :placeholder="$t('title_placeholder')"
            tag="h1"
            tabindex="-1"
            data-page-title
          />
        </template>
        <template #right>
          <UButton
            variant="ghost"
            icon="i-iconoven-search"
            size="lg"
            class="text-inherit"
            :aria-label="$t('document_search.open')"
            @click="searchStore.open()"
          />
          <LabelSelectionButton v-if="doc" v-model="doc.labels" />
          <DocumentStatusSelectionButton
            v-if="doc && doc.type === 'task'"
            :status="doc.status"
            :priority="doc.priority"
            :due="doc.due"
            @update:status="handleProgress({ status: $event })"
            @update:priority="handleProgress({ priority: $event })"
            @update:due="handleProgress({ due: $event })"
          />
          <UDropdownMenu :items="menuItems" size="xl">
            <UButton
              variant="ghost"
              icon="i-iconoven-more-vertical"
              size="lg"
              class="text-inherit"
              :aria-label="$t('open_menu')"
            />
          </UDropdownMenu>
        </template>
      </DocumentHeader>
      <AppSearchOverlay v-else />
    </Transition>
    <!-- Content -->
    <div v-if="doc" class="z-10 mx-auto px-4 my-24" style="width: min(100%, 70ch)">
      <p v-if="peers.length" class="text-sm text-muted px-1 mb-2">
        {{ $t('sharing.editing_now', { names: peers.join(', ') }) }}
      </p>
      <EditorMarkdown
        v-model="doc.body"
        autofocus
        :collab="collab"
        :seed-markdown="crdtSeed"
        :placeholder="$t('content_markdown_placeholder')"
        :max-length="doc.type === 'journal' ? JOURNAL_ENTRY_MAX_LENGTH : null"
      />
    </div>
  </article>
</template>
