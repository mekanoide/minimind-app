<script setup lang="ts">
import type { DocumentSummary } from '../../../types/v6'
import type { TaskStatus } from '../../constants/tasks'

const props = withDefaults(
  defineProps<{
    status: TaskStatus
    title: string
    documents: DocumentSummary[]
    readonly?: boolean
  }>(),
  { readonly: false }
)

const emit = defineEmits<{
  (event: 'drop', id: string, status: TaskStatus): void
  (event: 'open', document: DocumentSummary): void
  (event: 'details', document: DocumentSummary): void
  (event: 'status', document: DocumentSummary, status: TaskStatus): void
}>()

const { t } = useI18n()
const isOver = ref(false)

function handleDragOver(event: DragEvent): void {
  if (props.readonly) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  isOver.value = true
}

function handleDragLeave(event: DragEvent): void {
  const next = event.relatedTarget as Node | null
  if (next && (event.currentTarget as Node)?.contains(next)) return
  isOver.value = false
}

function handleDrop(event: DragEvent): void {
  isOver.value = false
  if (props.readonly) return
  const id = event.dataTransfer?.getData('text/plain')
  if (!id) return
  emit('drop', id, props.status)
}
</script>

<template>
  <section
    class="flex min-h-32 flex-col gap-3 rounded-2xl border border-default p-3 transition-colors"
    :class="isOver ? 'border-primary bg-elevated/40' : 'bg-elevated/10'"
    :aria-label="title"
    @dragover="handleDragOver"
    @dragleave="handleDragLeave"
    @drop.prevent="handleDrop"
  >
    <header class="flex items-center gap-2">
      <h2 class="font-bold">{{ title }}</h2>
      <span class="rounded-full bg-elevated px-2 text-sm text-dimmed">
        {{ documents.length }}
      </span>
    </header>

    <ul v-if="documents.length > 0" class="space-y-2">
      <li v-for="document in documents" :key="document.id">
        <ViewKanbanCard
          :document="document"
          :readonly="readonly"
          @open="emit('open', $event)"
          @details="emit('details', $event)"
          @status="(target, status) => emit('status', target, status)"
        />
      </li>
    </ul>
    <p v-else class="text-sm text-dimmed">{{ t('views.no_tasks') }}</p>
  </section>
</template>
