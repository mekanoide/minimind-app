<script setup lang="ts">
import type { DropdownMenuItem } from '#ui/types'
import type { DocumentSummary } from '../../../types/v6'
import { BOARD_COLUMNS } from '../../constants/board'
import type { BoardStatus } from '../../constants/board'
import { renderMarkdownPreview } from '../../utils/markdown-content'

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
  (event: 'status', document: DocumentSummary, status: BoardStatus): void
}>()

const { t, locale } = useI18n()

/** Both fields are optional: the card renders whichever exists, never a hint. */
const title = computed(() => props.document.title)
const preview = computed(() => renderMarkdownPreview(props.document.excerpt))

/**
 * Three lines at most, shared between the two fields: one for the title and
 * two for the excerpt when both exist, three for the one that is alone.
 */
const titleClamp = computed(() => (preview.value ? 'line-clamp-1' : 'line-clamp-3'))
const previewClamp = computed(() => (title.value ? 'line-clamp-2' : 'line-clamp-3'))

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
  ...BOARD_COLUMNS.map((column) => ({
    label: t(column.labelKey),
    icon: column.icon,
    disabled: props.readonly || props.document.status === column.status,
    onSelect: () => emit('status', props.document, column.status)
  })),
  { type: 'separator' },
  {
    label: t('views.details'),
    icon: 'i-tabler-calendar-event',
    disabled: props.readonly,
    onSelect: () => emit('details', props.document)
  }
])

function open(): void {
  emit('open', props.document)
}

/**
 * The preview is rendered Markdown: a link inside it must navigate, every
 * other click belongs to the card and opens the Document.
 */
function handlePreviewClick(event: MouseEvent): void {
  if ((event.target as HTMLElement).closest('a')) return
  open()
}
</script>

<template>
  <article
    class="kanban-card cursor-pointer space-y-2 rounded-xl border border-default bg-elevated/40 p-3 transition-colors hover:bg-elevated/10 active:cursor-grabbing active:bg-elevated"
    @click="open"
  >
    <header class="flex items-start gap-2">
      <h3 v-if="title" class="min-w-0 flex-1 font-bold">
        <button
          type="button"
          class="w-full text-start hover:underline"
          :class="titleClamp"
          @click.stop="open"
        >
          {{ title }}
        </button>
      </h3>
      <!-- A card without a title still needs a focusable way in. -->
      <button v-else type="button" class="sr-only" @click.stop="open">
        {{ t('views.open_document') }}
      </button>
      <UDropdownMenu
        class="ms-auto shrink-0"
        :items="menuItems"
        :content="{ align: 'end' }"
        size="lg"
      >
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
      v-if="preview"
      class="markdown-preview text-toned text-sm leading-5 [&_*]:my-0 [&_*]:leading-5"
      :class="previewClamp"
      @click.stop="handlePreviewClick"
      v-html="preview"
    />

    <div
      v-if="document.due || document.priority"
      class="flex flex-wrap items-center gap-2 text-sm text-dimmed"
    >
      <span v-if="document.due" class="flex items-center gap-1">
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

<style scoped>
.kanban-card {
  rotate: random(-12deg, 12deg);
  &:active {
    transform: rotate(random(-30deg, 30deg));
  }
}
</style>
