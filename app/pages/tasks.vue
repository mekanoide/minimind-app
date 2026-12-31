<script setup lang="ts">
import type { DocumentSummary } from '../../types/v6'
import { boardStatusLabelKey } from '../utils/board'
import type { BoardOrder, BoardStatus } from '../../types/board'
import {
  filterDocumentsByType,
  nextBoardTopPosition
} from '../utils/document-views'

definePageMeta({
  layout: false
})

const spacesStore = useSpacesStore()
const documentsStore = useDocumentsStore()
const { documents } = storeToRefs(documentsStore)
const { t } = useI18n()

/** The Board scrolls inside its columns, never on the page itself. */
onMounted(() => document.documentElement.classList.add('board-view'))
onBeforeUnmount(() => document.documentElement.classList.remove('board-view'))

/** Board owns tasks only. */
const viewDocuments = computed(() => filterDocumentsByType(documents.value, 'task'))

const { filteredDocuments, isFiltering } = useFilteredDocuments(viewDocuments)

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

/**
 * Last top position handed out per column. A burst of captures can outrun the
 * live list, so a later create must still stack above the one before it.
 */
const pendingTopPosition = new Map<BoardStatus, number>()

/**
 * The column owns the status; the title is the only thing the user types.
 * The new Task takes the first position, above the rest of the column.
 */
async function createDocument(status: BoardStatus, title: string): Promise<void> {
  if (isReadOnly.value) return

  const positions = documents.value
    .filter((document) => document.type === 'task' && document.status === status)
    .map((document) => document.position)
  const pending = pendingTopPosition.get(status)
  if (pending !== undefined) positions.push(pending)

  const position = nextBoardTopPosition(positions)
  pendingTopPosition.set(status, position)
  await documentsStore.createDocument({ type: 'task', title, status, position })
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

async function saveDetails(payload: { due: number | null; priority: boolean }): Promise<void> {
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
         to clear; the cards keep their stored positions meanwhile. The height
         stops at the viewport so every column scrolls independently and the
         page itself does not start scrolling first. -->
      <div class="h-[calc(100dvh-8rem)] w-full min-w-0 lg:h-[calc(100dvh-6.5rem)]">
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
      </div>

    <p class="sr-only" role="status">{{ statusMessage }}</p>

    <ViewDocumentDetailsDialog
      v-if="selectedDocument"
      v-model="isDetailsOpen"
      :document="selectedDocument"
      @save="saveDetails"
    />
  </NuxtLayout>
</template>

<style>
html.board-view {
  overflow: hidden;
}
</style>
