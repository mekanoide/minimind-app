<script setup lang="ts">
import type { Priority } from '../../types/content'
import type { DocumentSummary } from '../../types/v6'
import { boardStatusLabelKey } from '../constants/board'
import type { BoardOrder, BoardStatus } from '../constants/board'

definePageMeta({
  layout: false
})

const spacesStore = useSpacesStore()
const documentsStore = useDocumentsStore()
const searchStore = useSearchStore()
const { documents } = storeToRefs(documentsStore)
const { t } = useI18n()

/** A polite announcement: one move, one message, not one per rendered card. */
const statusMessage = ref('')

const composer = useTemplateRef<{ focus: () => void }>('composer')
useCaptureShortcut(composer)

const {
  handleSave: handleComposerSave,
  handleClose: handleComposerClose,
  handleExpand: handleExpandNote
} = useDocumentDraftComposer()

const isReadOnly = computed(() => spacesStore.isCurrentSpaceReadOnly)

const selectedDocument = ref<DocumentSummary | null>(null)
const isDetailsOpen = ref(false)

function openDocument(document: DocumentSummary): void {
  void navigateTo(`/d/${document.id}`)
}

function openDetails(document: DocumentSummary): void {
  selectedDocument.value = document
  isDetailsOpen.value = true
}

async function setStatus(
  document: DocumentSummary,
  status: BoardStatus
): Promise<void> {
  if (isReadOnly.value) return
  await documentsStore.updateDocument(document.id, { status })

  statusMessage.value = ''
  await nextTick()
  statusMessage.value = t('views.moved_to', {
    title: document.title || t('untitled'),
    status: t(boardStatusLabelKey(status))
  })
}

/**
 * A drag announces itself once, no matter how many rows the order rewrote: the
 * screen reader hears the move, not the bookkeeping.
 */
function movedDocument(
  orders: BoardOrder[]
): { title: string; status: BoardStatus } | null {
  for (const order of orders) {
    for (const id of order.ids) {
      const document = documents.value.find((row) => row.id === id)
      if (document && document.status !== order.status) {
        return { title: document.title, status: order.status }
      }
    }
  }
  return null
}

async function applyReorder(orders: BoardOrder[]): Promise<void> {
  if (isReadOnly.value) return
  const moved = movedDocument(orders)
  await documentsStore.reorderDocuments(orders)

  if (!moved) return
  statusMessage.value = ''
  await nextTick()
  statusMessage.value = t('views.moved_to', {
    title: moved.title || t('untitled'),
    status: t(boardStatusLabelKey(moved.status))
  })
}

async function saveDetails(payload: {
  due: number | null
  priority: Priority
}): Promise<void> {
  if (!selectedDocument.value || isReadOnly.value) return
  await documentsStore.updateDocument(selectedDocument.value.id, payload)
}
</script>

<template>
  <NuxtLayout name="default">
    <template #subheader>
      <ViewHeader>
        <DocumentComposer
          ref="composer"
          v-show="!searchStore.isOpen"
          class="mb-2"
          :content-placeholder="$t('dashboard.add_placeholder')"
          :title-placeholder="$t('title_placeholder')"
          draft-key="board"
          :disabled="isReadOnly"
          @save="handleComposerSave"
          @close="handleComposerClose"
          @expand="handleExpandNote"
        />
      </ViewHeader>
    </template>

    <ViewKanbanBoard
      v-if="documents.length > 0"
      :documents="documents"
      :readonly="isReadOnly"
      @open="openDocument"
      @details="openDetails"
      @status="setStatus"
      @reorder="applyReorder"
    />
    <UiEmptyState v-else :title="$t('views.empty')" />

    <p class="sr-only" role="status">{{ statusMessage }}</p>

    <ViewDocumentDetailsDialog
      v-if="selectedDocument"
      v-model="isDetailsOpen"
      :document="selectedDocument"
      @save="saveDetails"
    />
  </NuxtLayout>
</template>
