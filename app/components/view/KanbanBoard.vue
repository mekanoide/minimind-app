<script setup lang="ts">
import type { DocumentSummary } from '../../../types/v6'
import { BOARD_COLUMNS } from '../../constants/board'
import type { BoardOrder, BoardStatus } from '../../../types/board'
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

const board = useTemplateRef<HTMLElement>('board')
const canPan = ref(false)
const isPanning = ref(false)
const dragTarget = ref<BoardStatus | null>(null)

let panPointerId: number | null = null
let panStartX = 0
let panStartScrollLeft = 0

/** The column grid overflows only when the viewport is narrower than it. */
function updateCanPan(): void {
  const el = board.value
  canPan.value = !!el && el.scrollWidth > el.clientWidth
}

let resizeObserver: ResizeObserver | undefined

onMounted(() => {
  updateCanPan()
  if (typeof ResizeObserver === 'undefined') return
  resizeObserver = new ResizeObserver(updateCanPan)
  if (board.value) resizeObserver.observe(board.value)
})

onBeforeUnmount(() => resizeObserver?.disconnect())

function isInteractiveTarget(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest(
      'article, button, a, input, textarea, select, [role="button"], [contenteditable="true"]'
    ) !== null
  )
}

/**
 * Mouse users pan the Board the way they pan a map: drag the surface, not the
 * cards. Cards keep their own drag-to-reorder behaviour, and touch devices use
 * the native horizontal scroll.
 */
function handlePointerDown(event: PointerEvent): void {
  if (event.pointerType !== 'mouse' || event.button !== 0) return
  if (isInteractiveTarget(event.target)) return

  const el = board.value
  if (!el || el.scrollWidth <= el.clientWidth) return

  panPointerId = event.pointerId
  panStartX = event.clientX
  panStartScrollLeft = el.scrollLeft
  isPanning.value = true
  el.setPointerCapture(event.pointerId)
  event.preventDefault()
}

function handlePointerMove(event: PointerEvent): void {
  if (!isPanning.value || event.pointerId !== panPointerId) return
  const el = board.value
  if (!el) return

  el.scrollLeft = panStartScrollLeft - (event.clientX - panStartX)
  event.preventDefault()
}

function stopPanning(event: PointerEvent): void {
  if (event.pointerId !== panPointerId) return

  const el = board.value
  if (el?.hasPointerCapture(event.pointerId)) {
    el.releasePointerCapture(event.pointerId)
  }
  panPointerId = null
  isPanning.value = false
}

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
  <!-- The four columns sit side by side and scroll horizontally. Each column
       owns its vertical scroll, so the Board never grows the page and long
       collections stay inside their status. -->
  <section
    ref="board"
    tabindex="0"
    :aria-label="t('views.tasks')"
    class="kanban-board quiet-scrollbar grid h-full min-h-0 overflow-x-auto gap-4 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-[-0.125rem] focus-visible:outline-primary"
    :class="{
      'cursor-grab': canPan && !isPanning,
      'cursor-grabbing select-none': isPanning,
      'is-panning': isPanning
    }"
    @pointerdown="handlePointerDown"
    @pointermove="handlePointerMove"
    @pointerup="stopPanning"
    @pointercancel="stopPanning"
    @lostpointercapture="stopPanning"
  >
    <ViewKanbanColumn
      v-for="column in BOARD_COLUMNS"
      :key="String(column.status)"
      :status="column.status"
      :title="t(column.labelKey)"
      :documents="documentsFor(column.status)"
      :readonly="readonly"
      :sortable="sortable"
      :drag-over="dragTarget === column.status"
      @reorder="queueOrder"
      @drag-target="dragTarget = $event"
      @open="emit('open', $event)"
      @details="emit('details', $event)"
      @status="(document, next) => emit('status', document, next)"
      @create="(column, title) => emit('create', column, title)"
    />
  </section>
</template>

<style scoped>
.kanban-board {
  grid-template-columns: repeat(4, minmax(16rem, 32rem));
  scroll-snap-type: x mandatory;
}

.kanban-board.is-panning {
  scroll-snap-type: none;
}
</style>
