<script setup lang="ts">
import { watchDebounced } from '@vueuse/core'
import * as Y from 'yjs'
import { useNotesStore } from '../../stores/notes'
import type { Note } from '../../../types/content'
import {
  encodeUpdate,
  createDocumentDoc,
  DOCUMENT_BODY_FIELD,
  registerOpenDocument,
  unregisterOpenDocument
} from '../../services/document-crdt'
import {
  appendCrdtUpdate,
  catchUpDocumentCrdt
} from '../../services/space-content-sync'
import type { SpaceContentContext } from '../../services/space-content-sync'
import { useSpaceContentSync } from '../../composables/useSpaceContentSync'
import {
  applyAwarenessUpdate,
  Awareness,
  encodeAwarenessUpdate
} from 'y-protocols/awareness'
import {
  decodePresenceBytes,
  encodePresenceBytes,
  openSpaceBroadcast
} from '../../services/space-broadcast'
import type {
  BroadcastClient,
  SpaceBroadcast
} from '../../services/space-broadcast'
import { loadSpaceShare } from '../../services/space-sharing'
import { openCrdtBlob, sealCrdtPayload } from '../../services/document-crdt'
import { CONTEXT_COLOR_NAMES } from '../../constants/colors'

definePageMeta({
  layout: 'headerless'
})

const route = useRoute()
const notesStore = useNotesStore()
const contextsStore = useContextsStore()

const { t } = useI18n()
const searchStore = useSearchStore()

const note = ref<Note>()
const isInitialLoad = ref<boolean>(true)

/**
 * A note of a shared Space edits a Yjs document: catch up from the encrypted
 * log on open, append every local change, and let the editor render the merged
 * body. The v5 row stays the Markdown projection, so search, export and the
 * list keep working.
 */
const { contextFor } = useSpaceContentSync()
const supabase = useSupabaseClient()
const crdtDoc = shallowRef<Y.Doc | null>(null)
const crdtAwareness = shallowRef<Awareness | null>(null)
const crdtSeed = ref('')
const peers = ref<string[]>([])
let crdtContext: SpaceContentContext | null = null
let broadcast: SpaceBroadcast | null = null
let pendingUpdates: Uint8Array[] = []
let pushTimer: ReturnType<typeof setTimeout> | null = null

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
function aliasColor(alias: string): string {
  let hash = 0
  for (const character of alias) {
    hash = (hash * 31 + character.charCodeAt(0)) % 9973
  }
  const name = CONTEXT_COLOR_NAMES[hash % CONTEXT_COLOR_NAMES.length] ?? '01'
  return `var(--color-context-${name})`
}

function scheduleCrdtPush(): void {
  if (pushTimer) return
  pushTimer = setTimeout(() => {
    pushTimer = null
    void flushCrdtUpdates()
  }, 800)
}

/** Merges the queued Yjs updates into one log entry. */
async function flushCrdtUpdates(): Promise<void> {
  if (!crdtContext || !note.value || pendingUpdates.length === 0) return
  const merged = Y.mergeUpdates(pendingUpdates)
  pendingUpdates = []
  try {
    await appendCrdtUpdate(
      crdtContext,
      note.value.id,
      encodeUpdate(merged),
      'notes'
    )
  } catch (cause) {
    console.warn('[sharing] Could not append the CRDT update:', cause)
  }
}

async function setupCrdt(loadedNote: Note): Promise<void> {
  if (!contextsStore.isSpaceShared(loadedNote.contextId)) return

  const context = await contextFor(loadedNote.contextId)
  if (!context) return

  const doc = createDocumentDoc()
  try {
    const result = await catchUpDocumentCrdt({
      client: context.client,
      documentId: loadedNote.id,
      keyring: context.keyring,
      doc
    })
    if (result.needsSeed) crdtSeed.value = loadedNote.content
  } catch (cause) {
    // Offline or the Space is unreadable: keep the plain editor on the
    // projection instead of blocking the note.
    console.warn('[sharing] Could not load the collaborative body:', cause)
    return
  }

  // Presence: the alias comes from the Space share record, the colour is
  // derived from it so a cursor reads the same on every device.
  const share = await loadSpaceShare(context.database, loadedNote.contextId)
  const alias = share?.alias ?? ''
  const awareness = new Awareness(doc)
  awareness.setLocalStateField('user', { name: alias, color: aliasColor(alias) })

  const sealUpdate = async (update: Uint8Array) => {
    const dek = context.keyring.get(context.epoch)
    if (!dek) throw new Error('epoch_key_missing')
    return {
      epoch: context.epoch,
      blob: await sealCrdtPayload(
        dek,
        encodeUpdate(update),
        loadedNote.id,
        context.epoch
      )
    }
  }

  const transport = openSpaceBroadcast({
    client: supabase as unknown as BroadcastClient,
    spaceId: loadedNote.contextId,
    documentId: loadedNote.id,
    seal: sealUpdate,
    open: async (epoch, blob) => {
      const dek = context.keyring.get(epoch)
      if (!dek) return null
      const payload = await openCrdtBlob(dek, blob, loadedNote.id, epoch)
      return payload ? decodePresenceBytes(payload.y) : null
    },
    onRemoteUpdate: (update) => Y.applyUpdate(doc, update, 'remote'),
    onRemotePresence: (peer) => {
      if (!peer.awareness) return
      applyAwarenessUpdate(
        awareness,
        decodePresenceBytes(peer.awareness),
        'remote'
      )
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

  doc.on('update', (update: Uint8Array, origin: unknown) => {
    if (origin === 'remote' || origin === 'remote-snapshot') return
    // Fast path: the other devices see the edit now. Durable path: the log.
    transport.sendUpdate(update)
    pendingUpdates.push(update)
    scheduleCrdtPush()
  })

  crdtContext = context
  crdtDoc.value = doc
  crdtAwareness.value = awareness
  broadcast = transport
  // The sync pass feeds this doc while the note is open.
  registerOpenDocument(loadedNote.id, doc)
  // Announce presence in case the subscribe event fired before this point.
  sendPresence()
}

const menuItems = [
  {
    label: note.value ? t('remove_from_favourites') : t('add_to_favourites'),
    icon: 'i-mingcute-star-line',
    onClick: handleToggleFavourite
  },
  {
    label: t('notes.export'),
    icon: 'i-mingcute-download-line',
    onClick: handleExport
  },
  {
    label: t('move_to_another_context'),
    icon: 'i-mingcute-forward-2-line',
    onClick: handleMoveToAnotherContext
  },
  {
    label: t('notes.delete'),
    icon: 'i-mingcute-delete-line',
    onClick: handleDelete
  }
]

async function handleToggleFavourite() {
  if (!note.value) return
  notesStore.toggleFavouriteNote(note.value.id)
}

async function handleExport() {
  if (!note.value) return

  const blob = new Blob([note.value.content], { type: 'text/markdown' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${note.value.title || 'note'}.md`
  a.click()
  URL.revokeObjectURL(url)
}

function handleMoveToAnotherContext() {
  if (!note.value) return
  contextsStore.openContextSwitcherForMove('notes', [note.value.id])
}

async function handleUpdateNote() {
  if (!note.value || !note.value.id) return

  const rawNote = toRaw(note.value)

  const noteUpdates = {
    ...rawNote
  }
  await notesStore.updateNote(noteUpdates)
}

onMounted(async () => {
  const noteId = route.params.id as string
  const loadedNote = await notesStore.getNoteById(noteId)
  if (loadedNote) {
    loadedNote.labels = loadedNote.labels ?? []
    // Resolve the collaborative body before the editor mounts, so it binds to
    // the Y.Doc on its first render instead of the Markdown projection.
    await setupCrdt(loadedNote)
  }
  note.value = loadedNote
})

onBeforeUnmount(() => {
  if (pushTimer) {
    clearTimeout(pushTimer)
    pushTimer = null
  }
  void flushCrdtUpdates()
  broadcast?.close()
  broadcast = null
  crdtAwareness.value?.destroy()
  crdtAwareness.value = null
  if (note.value) unregisterOpenDocument(note.value.id, crdtDoc.value ?? undefined)
  crdtDoc.value?.destroy()
  crdtDoc.value = null
})

function handleBack() {
  navigateTo('/notes')
}

/**
 * Deletes a note and adds a toast notification that allows the user to undo the deletion.
 * @returns A promise that resolves when the note is deleted.
 */
async function handleDelete() {
  if (!note.value) return

  await notesStore.removeNote(note.value.id)
  navigateTo('/notes')

  const toast = useToast()
  const toastInstance = toast.add({
    title: t('notes.deleted'),
    icon: 'i-mingcute-delete-line',
    duration: 5000,
    actions: [
      {
        label: t('undo'),
        size: 'md',
        onClick: async () => {
          if (!note.value) return
          await notesStore.restoreNote(note.value.id)
          toast.remove(toastInstance.id)
        }
      }
    ]
  })
}

// Observe changes in content and title
watchDebounced(
  note,
  () => {
    if (isInitialLoad.value) {
      isInitialLoad.value = false
      return
    }
    handleUpdateNote()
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
            icon="i-mingcute-arrow-left-line"
            size="lg"
            :ui="{ base: 'text-current hover:bg-white/20' }"
            :aria-label="$t('back')"
            @click="handleBack"
          />
          <EditableTextField
            v-if="note"
            v-model="note.title"
            class="flex-1 font-bold"
            :placeholder="$t('title_placeholder')"
            tag="h1"
          />
        </template>
        <template #right>
          <UButton
            variant="ghost"
            icon="i-mingcute-search-line"
            size="lg"
            class="text-inherit"
            :aria-label="$t('document_search.open')"
            @click="searchStore.open()"
          />
          <LabelSelectionButton v-if="note" v-model="note.labels" />
          <UDropdownMenu :items="menuItems" size="lg">
            <UButton
              variant="ghost"
              icon="i-mingcute-more-2-line"
              size="lg"
              class="text-inherit"
              :aria-label="$t('open_menu')"
            />
          </UDropdownMenu>
        </template>
      </DocumentHeader>
      <DocumentSearchBar v-else />
    </Transition>
    <!-- Content -->
    <div
      v-if="note"
      class="z-10 mx-auto px-4 mt-24 pb-2"
      style="width: min(100%, 80ch)"
    >
      <p v-if="peers.length" class="text-sm text-muted px-1 mb-2">
        {{ $t('sharing.editing_now', { names: peers.join(', ') }) }}
      </p>
      <MarkdownEditor
        v-if="note"
        v-model="note.content"
        autofocus
        :collab="collab"
        :seed-markdown="crdtSeed"
        :placeholder="$t('content_markdown_placeholder')"
      />
    </div>
  </article>
</template>

<style scoped>
article::before {
  content: '';
  display: block;
  position: fixed;
  inset: 0 0 auto 0;
  width: 100%;
  height: 0.5rem;
  background-color: var(--ui-primary);
  z-index: 10;
}
</style>
