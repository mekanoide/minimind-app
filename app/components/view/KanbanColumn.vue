<script setup lang="ts">
import { VueDraggable } from 'vue-draggable-plus'
import type { DocumentSummary } from '../../../types/v6'
import type { BoardStatus } from '../../constants/board'

const props = withDefaults(
  defineProps<{
    status: BoardStatus
    title: string
    documents: DocumentSummary[]
    readonly?: boolean
  }>(),
  { readonly: false }
)

const emit = defineEmits<{
  (event: 'reorder', status: BoardStatus, ids: string[]): void
  (event: 'open', document: DocumentSummary): void
  (event: 'details', document: DocumentSummary): void
  (event: 'status', document: DocumentSummary, status: BoardStatus): void
}>()

const { t } = useI18n()

/**
 * Sortable writes the dropped order into this model; the setter turns it into
 * ids and lets the Board persist positions. `documents` stays the source of
 * truth, so a failed write cannot leave a phantom order behind.
 */
const ordered = computed({
  get: () => props.documents,
  set: (rows: DocumentSummary[]) =>
    emit(
      'reorder',
      props.status,
      rows.map((row) => row.id)
    )
})
</script>

<template>
  <section
    class="flex min-h-32 flex-col gap-3 rounded-2xl border border-default bg-elevated/10 p-3"
    :aria-label="title"
  >
    <header class="flex items-center gap-2">
      <h2 class="font-bold">{{ title }}</h2>
      <span class="rounded-full bg-elevated px-2 text-sm text-dimmed">
        {{ documents.length }}
      </span>
    </header>

    <VueDraggable
      v-model="ordered"
      tag="ul"
      group="board"
      class="min-h-16 space-y-2"
      :disabled="readonly"
      :animation="150"
      :delay="200"
      :delay-on-touch-only="true"
      ghost-class="opacity-40"
    >
      <li v-for="document in ordered" :key="document.id">
        <ViewKanbanCard
          :document="document"
          :readonly="readonly"
          @open="emit('open', $event)"
          @details="emit('details', $event)"
          @status="(target, status) => emit('status', target, status)"
        />
      </li>
    </VueDraggable>
    <p v-if="documents.length === 0" class="text-sm text-dimmed">
      {{ t('views.no_documents') }}
    </p>
  </section>
</template>
