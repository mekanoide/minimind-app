<script setup lang="ts">
import type { DropdownMenuItem } from '#ui/types'
import type { DocumentSummary } from '../../../types/v6'
import { renderMarkdownPreview } from '../../utils/markdown-content'

const props = withDefaults(
  defineProps<{
    document: DocumentSummary
    selected?: boolean
  }>(),
  { selected: false }
)

const emit = defineEmits<{
  (event: 'open', document: DocumentSummary): void
  (event: 'select', document: DocumentSummary): void
  (event: 'action', document: DocumentSummary, action: 'favourite' | 'move' | 'delete'): void
}>()

const { t, locale } = useI18n()

/**
 * The title is optional. The card hides the heading when the document has no
 * title; the accessible name still needs something to announce.
 */
const title = computed(() => props.document.title)
const label = computed(() => title.value || t('untitled'))
const preview = computed(() => renderMarkdownPreview(props.document.excerpt))

const menuItems = computed<DropdownMenuItem[]>(() => [
  {
    label: t('select'),
    icon: 'i-iconoven-checkbox',
    onSelect: () => emit('select', props.document)
  },
  { type: 'separator' },
  {
    label: props.document.favourite ? t('remove_from_favourites') : t('add_to_favourites'),
    icon: 'i-iconoven-star',
    onSelect: () => emit('action', props.document, 'favourite')
  },
  {
    label: t('move_to_another_context'),
    icon: 'i-iconoven-arrow-right',
    onSelect: () => emit('action', props.document, 'move')
  },
  { type: 'separator' },
  {
    label: t('delete'),
    icon: 'i-iconoven-trash',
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

function handleCardClick(event: MouseEvent): void {
  // Links inside the preview keep working: the card must not swallow their
  // navigation.
  if ((event.target as HTMLElement).closest('a')) return
  open()
}
</script>

<template>
  <UContextMenu :items="menuItems" size="xl">
    <UiMasonryItem
      :selected="selected"
      @pointerdown="handlePointerDown"
      @pointerup="clearPress"
      @pointerleave="clearPress"
      @pointercancel="clearPress"
      @click="handleCardClick"
    >
      <h3 v-if="title" class="font-bold text-xl">
        <button type="button" class="text-start" @click.stop="open">
          {{ title }}
        </button>
      </h3>
      <!-- An entry without a title still needs a focusable way in. -->
      <button v-else type="button" class="sr-only" @click.stop="open">
        {{ label }}
      </button>
      <div v-if="preview" class="text-toned markdown-preview line-clamp-4" v-html="preview" />
      <LabelChips v-if="document.labels.length > 0" :labels="document.labels" />
      <footer class="flex items-center justify-between gap-2 text-sm text-dimmed">
        <NuxtTime
          :locale="locale"
          :datetime="document.updatedAt"
          date-style="short"
          time-style="short"
        />
        <UDropdownMenu :items="menuItems" :content="{ align: 'end' }" size="xl">
          <UButton
            icon="i-iconoven-more-vertical"
            variant="ghost"
            color="neutral"
            size="sm"
            square
            :aria-label="t('open_menu')"
            @pointerdown.stop
            @pointerup.stop
            @click.stop
          />
        </UDropdownMenu>
      </footer>
    </UiMasonryItem>
  </UContextMenu>
</template>
