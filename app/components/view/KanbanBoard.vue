<script setup lang="ts">
import type { DocumentSummary } from '../../../types/v6'
import { BOARD_COLUMNS } from '../../constants/board'
import type { BoardOrder, BoardStatus } from '../../constants/board'
import { sortBoardColumn } from '../../utils/document-views'

const props = withDefaults(
  defineProps<{
    documents: DocumentSummary[]
    readonly?: boolean
    /** Drag reordering is off while a filter hides part of the columns. */
    sortable?: boolean
  }>(),
  { readonly: false, sortable: true }
)

const emit = defineEmits<{
  (event: 'open', document: DocumentSummary): void
  (event: 'details', document: DocumentSummary): void
  (event: 'status', document: DocumentSummary, status: BoardStatus): void
  (event: 'reorder', orders: BoardOrder[]): void
  (event: 'create', status: BoardStatus, title: string): void
}>()

const { t } = useI18n()

function documentsFor(status: BoardStatus): DocumentSummary[] {
  return sortBoardColumn(props.documents.filter((document) => document.status === status))
}

/**
 * A cross-column drop reaches both columns in the same tick: one adds the card,
 * the other removes it. Queueing the setters merges them into a single write,
 * so the Board never persists a half-applied move.
 */
const pendingOrders = new Map<BoardStatus, string[]>()
let flushQueued = false

function queueOrder(status: BoardStatus, ids: string[]): void {
  pendingOrders.set(status, ids)
  if (flushQueued) return
  flushQueued = true
  queueMicrotask(() => {
    flushQueued = false
    const orders = Array.from(pendingOrders, ([column, order]) => ({
      status: column,
      ids: order
    }))
    pendingOrders.clear()
    emit('reorder', orders)
  })
}
</script>

<template>
  <!-- Mobile keeps the four columns side by side and scrolls horizontally.
       Each column owns its vertical scroll, so the Board never grows the page
       and long collections stay inside their status. -->
  <section class="kanban-board grid h-full min-h-0 gap-8 overflow-x-auto">
    <ViewKanbanColumn
      v-for="column in BOARD_COLUMNS"
      :key="String(column.status)"
      :status="column.status"
      :title="t(column.labelKey)"
      :documents="documentsFor(column.status)"
      :readonly="readonly"
      :sortable="sortable"
      @reorder="queueOrder"
      @open="emit('open', $event)"
      @details="emit('details', $event)"
      @status="(document, next) => emit('status', document, next)"
      @create="(column, title) => emit('create', column, title)"
    />
  </section>
</template>

<style scoped>
.kanban-board {
  grid-template-columns: repeat(4, minmax(16rem, 36rem));
  scroll-snap-type: x mandatory;
}
</style>
