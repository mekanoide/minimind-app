<script setup lang="ts">
import type { DropdownMenuItem } from '#ui/types'
import type { DocumentSummary } from '../../../types/v6'
import { limitDocumentContent } from '../../utils/document-content'
import { renderMarkdownPreview } from '../../utils/markdown-content'

const props = defineProps<{
  document: DocumentSummary
}>()

const emit = defineEmits<{
  (event: 'open', document: DocumentSummary): void
  (event: 'action', document: DocumentSummary, action: 'favourite' | 'move' | 'delete'): void
}>()

const { t, locale } = useI18n()

/** The title is optional: without one the entry is just its content. */
const title = computed(() => props.document.title)
const preview = computed(() =>
  renderMarkdownPreview(
    limitDocumentContent(props.document.type, props.document.excerpt)
  )
)

const menuItems = computed<DropdownMenuItem[]>(() => [
  {
    label: props.document.favourite
      ? t('remove_from_favourites')
      : t('add_to_favourites'),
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

function open(): void {
  emit('open', props.document)
}

/**
 * The preview is rendered Markdown: a link inside it must navigate, every
 * other click belongs to the entry and opens the Document.
 */
function handlePreviewClick(event: MouseEvent): void {
  if ((event.target as HTMLElement).closest('a')) return
  open()
}
</script>

<template>
  <UContextMenu :items="menuItems" size="xl">
    <article class="group flex items-baseline gap-4 py-2 md:gap-8" @click="open">
      <NuxtTime
        class="w-12 shrink-0 pt-1 text-base text-muted tabular-nums"
        :datetime="document.createdAt"
        :locale="locale"
        time-style="short"
      />

      <div class="min-w-0 flex-1 space-y-1">
        <h3 v-if="title" class="font-bold text-xl">
          <button type="button" class="text-start" @click.stop="open">
            {{ title }}
          </button>
        </h3>
        <!-- An entry without a title still needs a focusable way in. -->
        <button v-else type="button" class="sr-only" @click.stop="open">
          {{ t('views.open_document') }}
        </button>
        <div
          v-if="preview"
          class="text-toned markdown-preview text-lg"
          @click.stop="handlePreviewClick"
          v-html="preview"
        />
        <footer class="flex items-center gap-2">
          <UIcon
            v-if="document.favourite"
            name="i-iconoven-star"
            class="text-primary"
            aria-hidden="true"
          />
          <LabelChips v-if="document.labels.length > 0" :labels="document.labels" />
          <UDropdownMenu
            :items="menuItems"
            :content="{ align: 'end' }"
            size="xl"
            class="ms-auto"
          >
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
      </div>
    </article>
  </UContextMenu>
</template>
