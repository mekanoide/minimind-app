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
const { documents } = storeToRefs(documentsStore)
const { t } = useI18n()

const { filteredDocuments, isFiltering } = useFilteredDocuments(documents)

/** A polite announcement: one move, one message, not one per rendered card. */
const statusMessage = ref('')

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

/** The column owns the status; the title is the only thing the user types. */
async function createDocument(status: BoardStatus, title: string): Promise<void> {
  if (isReadOnly.value) return
  await documentsStore.createDocument({ title, status })
}

async function setStatus(document: DocumentSummary, status: BoardStatus): Promise<void> {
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
function movedDocument(orders: BoardOrder[]): { title: string; status: BoardStatus } | null {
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

async function saveDetails(payload: { due: number | null; priority: Priority }): Promise<void> {
  if (!selectedDocument.value || isReadOnly.value) return
  await documentsStore.updateDocument(selectedDocument.value.id, payload)
}
</script>

<template>
  <NuxtLayout name="default">
    <template #subheader>
      <!-- The Board captures inside each column, not in the header. -->
      <ViewHeader />
    </template>

    <!-- The columns render even when they are empty: each one keeps its capture
         field, so the Board is also the way to start from nothing. A filtered
         board only sees part of every column, so dragging waits for the filter
         to clear; the cards keep their stored positions meanwhile. -->
    <ViewKanbanBoard
      :documents="filteredDocuments"
      :readonly="isReadOnly"
      :sortable="!isFiltering"
      @open="openDocument"
      @details="openDetails"
      @status="setStatus"
      @reorder="applyReorder"
      @create="createDocument"
    />

    <p class="sr-only" role="status">{{ statusMessage }}</p>

    <ViewDocumentDetailsDialog
      v-if="selectedDocument"
      v-model="isDetailsOpen"
      :document="selectedDocument"
      @save="saveDetails"
    />
  </NuxtLayout>
</template>
