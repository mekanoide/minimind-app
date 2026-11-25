<script setup lang="ts">
import type { DropdownMenuItem } from '#ui/types'
import type { ProjectedDocument } from '../services/document-projection'
import { renderMarkdownPreview } from '../utils/markdown-content'

const props = withDefaults(
  defineProps<{
    document: ProjectedDocument
    selected?: boolean
  }>(),
  { selected: false }
)

const emit = defineEmits<{
  (event: 'open', document: ProjectedDocument): void
  (event: 'select', document: ProjectedDocument): void
  (
    event: 'action',
    document: ProjectedDocument,
    action: 'favourite' | 'move' | 'delete'
  ): void
}>()

const { t, locale } = useI18n()

/**
 * The title is optional. The card hides the heading when the document has no
 * title; the accessible name still needs something to announce.
 */
const title = computed(() => props.document.title)
const label = computed(() => title.value || t('untitled'))
const preview = computed(() => renderMarkdownPreview(props.document.body))

const menuItems = computed<DropdownMenuItem[]>(() => [
  {
    label: t('open_document'),
    icon: 'i-mingcute-arrow-right-line',
    onSelect: () => emit('open', props.document)
  },
  {
    label: t('select'),
    icon: 'i-mingcute-check-square-line',
    onSelect: () => emit('select', props.document)
  },
  { type: 'separator' },
  {
    label: props.document.favourite
      ? t('remove_from_favourites')
      : t('add_to_favourites'),
    icon: 'i-mingcute-star-line',
    onSelect: () => emit('action', props.document, 'favourite')
  },
  {
    label: t('move_to_another_context'),
    icon: 'i-mingcute-forward-2-line',
    onSelect: () => emit('action', props.document, 'move')
  },
  { type: 'separator' },
  {
    label: t('delete'),
    icon: 'i-mingcute-delete-line',
    color: 'error',
    onSelect: () => emit('action', props.document, 'delete')
  }
])

/**
 * A long press starts selection on any pointer: touch has no right-click, and
 * on desktop it is the fastest way in. A click that follows it must not open
 * the Document as well.
 */
const LONG_PRESS_MS = 500
let pressTimer: ReturnType<typeof setTimeout> | null = null
let didLongPress = false

function clearPress(): void {
  if (pressTimer) {
    clearTimeout(pressTimer)
    pressTimer = null
  }
}

function handlePointerDown(): void {
  didLongPress = false
  clearPress()
  pressTimer = setTimeout(() => {
    didLongPress = true
    emit('select', props.document)
  }, LONG_PRESS_MS)
}

function open(): void {
  if (didLongPress) {
    didLongPress = false
    return
  }
  emit('open', props.document)
}

function handleKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Enter' && event.key !== ' ') return
  event.preventDefault()
  open()
}
</script>

<template>
  <UContextMenu :items="menuItems">
    <MasonryCard
      :selected="selected"
      role="button"
      tabindex="0"
      :aria-label="label"
      @pointerdown="handlePointerDown"
      @pointerup="clearPress"
      @pointerleave="clearPress"
      @pointercancel="clearPress"
      @click="open"
      @keydown="handleKeydown"
    >
      <h3 v-if="title" class="font-bold text-xl">{{ title }}</h3>
      <div v-if="preview" class="text-toned markdown-preview line-clamp-6" v-html="preview" />
      <LabelList v-if="document.labels.length > 0" :labels="document.labels" />
      <footer class="flex items-center gap-2 text-sm text-dimmed">
        <UIcon
          v-if="document.favourite"
          name="i-mingcute-star-fill"
          class="text-primary"
          aria-hidden="true"
        />
        <NuxtTime
          :locale="locale"
          :datetime="document.updatedAt"
          date-style="short"
          time-style="short"
        />
      </footer>
    </MasonryCard>
  </UContextMenu>
</template>
