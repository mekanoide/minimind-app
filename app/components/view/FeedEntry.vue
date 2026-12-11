<script setup lang="ts">
import type { DocumentSummary } from '../../../types/v6'
import { renderMarkdownPreview } from '../../utils/markdown-content'

const props = defineProps<{
  document: DocumentSummary
}>()

const emit = defineEmits<{
  (event: 'open', document: DocumentSummary): void
}>()

const { t, locale } = useI18n()

/** The title is optional: without one the entry is just its content. */
const title = computed(() => props.document.title)
const preview = computed(() => renderMarkdownPreview(props.document.excerpt))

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
  <article class="group flex items-baseline gap-4 py-2 md:gap-8" @click="open">
    <NuxtTime
      class="w-12 shrink-0 pt-1 text-sm text-muted tabular-nums"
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
        class="text-toned markdown-preview"
        @click.stop="handlePreviewClick"
        v-html="preview"
      />
      <footer class="flex items-center gap-2">
        <UIcon
          v-if="document.favourite"
          name="i-tabler-star-filled"
          class="text-primary"
          aria-hidden="true"
        />
        <LabelChips v-if="document.labels.length > 0" :labels="document.labels" />
      </footer>
    </div>
  </article>
</template>
