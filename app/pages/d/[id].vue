<script setup lang="ts">
import { watchDebounced } from '@vueuse/core'
import { useDocumentsStore } from '../../stores/documents'
import type { Document } from '../../types/v6'
import { useDocumentCollaboration } from '../../composables/useDocumentCollaboration'
import { useUndoableDeleteToast } from '../../composables/useUndoableDeleteToast'
import { DOCUMENT_TYPE_ROUTES } from '../../utils/document-views'
import { JOURNAL_ENTRY_MAX_LENGTH } from '../../constants/journal'

definePageMeta({
  layout: 'document'
})

const route = useRoute()
const documentsStore = useDocumentsStore()
const { showUndoableDelete } = useUndoableDeleteToast()

const { t } = useI18n()
const searchStore = useSearchStore()
const { isSyncing } = useSpaceContentSync()

const doc = ref<Document>()
const isInitialLoad = ref<boolean>(true)
const isInfoOpen = ref(false)
const {
  collab,
  seed: crdtSeed,
  peers,
  setup: setupCrdt,
  teardown: teardownCrdt
} = useDocumentCollaboration(doc)

const menuItems = computed(() => [
  {
    label: doc.value?.favourite ? t('remove_from_favourites') : t('add_to_favourites'),
    icon: 'i-iconoven-star',
    onClick: handleToggleFavourite
  },
  {
    label: t('document_info.open'),
    icon: 'i-iconoven-info-circle',
    disabled: !doc.value,
    onClick: handleOpenInfo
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

function handleOpenInfo() {
  if (!doc.value) return
  isInfoOpen.value = true
}

/** Only tasks carry status, priority and due date. */
async function handleProgress(changes: Partial<Pick<Document, 'status' | 'priority' | 'due'>>) {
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
  teardownCrdt()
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
  navigateTo('/documents')

  showUndoableDelete(t('notes.deleted'), () => documentsStore.restoreDocument(current.id))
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
    <div class="sticky top-0 z-30">
      <div class="relative">
        <DocumentHeader>
          <template #left>
            <UButton
              variant="ghost"
              icon="i-iconoven-arrow-left"
              size="xl"
              :ui="{ base: 'text-current hover:bg-white/20' }"
              :aria-label="$t('back')"
              @click="handleBack"
            />
            <UiEditableText
              v-if="doc"
              v-model="doc.title"
              class="flex-1 font-bold"
              :placeholder="$t('title_placeholder')"
              :edit-label="$t('title')"
              tag="h1"
              tabindex="-1"
              data-page-title
            />
          </template>
          <template #right>
            <UIcon
              v-if="isSyncing"
              name="i-iconoven-spinner"
              class="animate-spin opacity-70 size-6"
              role="status"
              :aria-label="$t('sync.syncing')"
            />
            <UButton
              variant="ghost"
              icon="i-iconoven-search"
              size="xl"
              class="text-inherit"
              :aria-label="$t('document_search.open')"
              @click="searchStore.open()"
            />
            <LabelSelectionButton v-if="doc" v-model="doc.labels" />
            <UDropdownMenu :items="menuItems" size="xl">
              <UButton
                variant="ghost"
                icon="i-iconoven-more-vertical"
                size="xl"
                class="text-inherit"
                :aria-label="$t('open_menu')"
              />
            </UDropdownMenu>
          </template>
        </DocumentHeader>
        <Transition name="slide-up">
          <AppSearchOverlay v-if="searchStore.isOpen" show-navigation />
        </Transition>
      </div>
      <!-- Task properties live in a horizontal subheader shared by every
           breakpoint. -->
    </div>
    <!-- Content -->
    <div v-if="doc" class="z-10 mx-auto flex w-full items-start justify-center px-4">
      <div class="my-8 min-w-0 w-full" style="width: min(100%, 70ch)">
        <p v-if="peers.length" class="text-sm text-muted px-1 mb-2">
          {{ $t('sharing.editing_now', { names: peers.join(', ') }) }}
        </p>
        <EditorMarkdown
          v-model="doc.body"
          :label="$t('editor.content')"
          :placeholder="$t('content_markdown_placeholder')"
          autofocus
          :collab="collab"
          :seed-markdown="crdtSeed"
          :max-length="doc.type === 'journal' ? JOURNAL_ENTRY_MAX_LENGTH : null"
        />
        <DocumentTaskProperties
          v-if="doc?.type === 'task'"
          class="mt-8 sticky bottom-0 bg-default/80 backdrop-blur-xl py-2"
          :status="doc.status"
          :priority="doc.priority"
          :due="doc.due"
          @update:status="handleProgress({ status: $event })"
          @update:priority="handleProgress({ priority: $event })"
          @update:due="handleProgress({ due: $event })"
        />
      </div>
    </div>
    <DocumentInfoDialog v-if="doc" v-model="isInfoOpen" :document="doc" />
  </article>
</template>
