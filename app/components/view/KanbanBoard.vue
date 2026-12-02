<script setup lang="ts">
import type { DocumentSummary } from '../../../types/v6'
import {
  TASK_STATUSES,
  TASK_STATUS_LABEL_KEYS
} from '../../constants/tasks'
import type { TaskStatus } from '../../constants/tasks'
import { sortTaskColumn } from '../../utils/document-views'

const props = withDefaults(
  defineProps<{
    documents: DocumentSummary[]
    readonly?: boolean
  }>(),
  { readonly: false }
)

const emit = defineEmits<{
  (event: 'open', document: DocumentSummary): void
  (event: 'details', document: DocumentSummary): void
  (event: 'status', document: DocumentSummary, status: TaskStatus): void
  (event: 'drop', id: string, status: TaskStatus): void
}>()

const { t } = useI18n()

function documentsFor(status: TaskStatus): DocumentSummary[] {
  return sortTaskColumn(
    props.documents.filter((document) => document.status === status)
  )
}
</script>

<template>
  <!-- Mobile keeps the three columns side by side and scrolls; desktop shows
       them together, so the board reads as one picture. -->
  <div
    class="grid auto-cols-[minmax(16rem,1fr)] grid-flow-col gap-4 overflow-x-auto pb-2 md:auto-cols-auto md:grid-flow-row md:grid-cols-3 md:overflow-visible"
  >
    <ViewKanbanColumn
      v-for="status in TASK_STATUSES"
      :key="status"
      :status="status"
      :title="t(TASK_STATUS_LABEL_KEYS[status])"
      :documents="documentsFor(status)"
      :readonly="readonly"
      @drop="(id, target) => emit('drop', id, target)"
      @open="emit('open', $event)"
      @details="emit('details', $event)"
      @status="(document, next) => emit('status', document, next)"
    />
  </div>
</template>
