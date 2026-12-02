<script setup lang="ts">
import type { DropdownMenuItem } from '#ui/types'
import type { DocumentSummary } from '../../../types/v6'
import {
  TASK_STATUSES,
  TASK_STATUS_ICONS,
  TASK_STATUS_LABEL_KEYS
} from '../../constants/tasks'
import type { TaskStatus } from '../../constants/tasks'

const props = withDefaults(
  defineProps<{
    document: DocumentSummary
    readonly?: boolean
  }>(),
  { readonly: false }
)

const emit = defineEmits<{
  (event: 'open', document: DocumentSummary): void
  (event: 'details', document: DocumentSummary): void
  (event: 'status', document: DocumentSummary, status: TaskStatus): void
}>()

const { t, locale } = useI18n()

const title = computed(() => props.document.title || t('untitled'))

const PRIORITY_LABEL_KEYS = {
  low: 'priority.low',
  medium: 'priority.medium',
  high: 'priority.high'
} as const

const priorityLabel = computed(() =>
  props.document.priority ? t(PRIORITY_LABEL_KEYS[props.document.priority]) : ''
)

const menuItems = computed<DropdownMenuItem[]>(() => [
  { label: t('views.move_to'), type: 'label' },
  ...TASK_STATUSES.map((status) => ({
    label: t(TASK_STATUS_LABEL_KEYS[status]),
    icon: TASK_STATUS_ICONS[status],
    disabled: props.readonly || props.document.status === status,
    onSelect: () => emit('status', props.document, status)
  })),
  { type: 'separator' },
  {
    label: t('views.task_details'),
    icon: 'i-tabler-calendar-event',
    disabled: props.readonly,
    onSelect: () => emit('details', props.document)
  }
])

function open(): void {
  emit('open', props.document)
}

function handleDragStart(event: DragEvent): void {
  if (props.readonly) {
    event.preventDefault()
    return
  }
  if (!event.dataTransfer) return
  event.dataTransfer.setData('text/plain', props.document.id)
  event.dataTransfer.effectAllowed = 'move'
}
</script>

<template>
  <article
    class="cursor-pointer space-y-2 rounded-xl border border-default bg-elevated/40 p-3 transition-colors hover:bg-elevated/10"
    @click="open"
  >
    <header class="flex items-start gap-2">
      <!-- Pointer-only affordance: the menu below is the keyboard and touch
           way to move the card, so the handle stays out of the tab order. -->
      <span
        v-if="!readonly"
        class="mt-0.5 shrink-0 cursor-grab touch-none select-none text-dimmed"
        draggable="true"
        aria-hidden="true"
        @dragstart="handleDragStart"
      >
        <UIcon name="i-tabler-grip-vertical" />
      </span>
      <button
        type="button"
        class="min-w-0 flex-1 text-start font-bold hover:underline"
        @click.stop="open"
      >
        {{ title }}
      </button>
      <UDropdownMenu :items="menuItems" :content="{ align: 'end' }" size="lg">
        <UButton
          icon="i-tabler-dots"
          variant="ghost"
          color="neutral"
          size="md"
          :aria-label="t('views.more_actions')"
          @click.stop
          @pointerdown.stop
        />
      </UDropdownMenu>
    </header>

    <div
      v-if="document.due || document.priority"
      class="flex flex-wrap items-center gap-2 text-sm text-dimmed"
    >
      <span
        v-if="document.due"
        class="flex items-center gap-1"
      >
        <UIcon name="i-tabler-calendar" aria-hidden="true" />
        <NuxtTime :datetime="document.due" :locale="locale" date-style="medium" />
      </span>
      <span v-if="document.priority" class="flex items-center gap-1">
        <UIcon name="i-tabler-flag" aria-hidden="true" />
        {{ priorityLabel }}
      </span>
    </div>
  </article>
</template>
