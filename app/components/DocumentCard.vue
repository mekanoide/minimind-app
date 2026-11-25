<script setup lang="ts">
import type { ProjectedDocument } from '../services/document-projection'
import { renderMarkdownPreview } from '../utils/markdown-content'

const props = defineProps<{
  document: ProjectedDocument
}>()

const emit = defineEmits<{
  (event: 'open', document: ProjectedDocument): void
}>()

const { t, locale } = useI18n()

/**
 * The title is optional. The card hides the heading when the document has no
 * title; the accessible name still needs something to announce.
 */
const title = computed(() => props.document.title)
const label = computed(() => title.value || t('untitled'))
const preview = computed(() => renderMarkdownPreview(props.document.body))
const sourceIcon = computed(() => {
  switch (props.document.sourceTable) {
    case 'tasks':
      return 'i-mingcute-checkbox-line'
    case 'lists':
      return 'i-mingcute-list-check-line'
    case 'entries':
      return 'i-mingcute-diary-line'
    default:
      return 'i-mingcute-sticker-line'
  }
})

function open(): void {
  emit('open', props.document)
}

function handleKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Enter' && event.key !== ' ') return
  event.preventDefault()
  open()
}
</script>

<template>
  <MasonryCard
    :selected="false"
    role="button"
    tabindex="0"
    :aria-label="label"
    @click="open"
    @keydown="handleKeydown"
  >
    <h3 v-if="title" class="font-bold">{{ title }}</h3>
    <div
      v-if="preview"
      class="markdown-preview text-sm line-clamp-3"
      :class="{ 'mt-2': title }"
      v-html="preview"
    />
    <LabelList v-if="document.labels.length > 0" :labels="document.labels" class="mt-2" />
    <footer class="mt-2 flex items-center gap-2 text-xs text-neutral-500">
      <UIcon :name="sourceIcon" size="16" aria-hidden="true" />
      <NuxtTime
        :locale="locale"
        :datetime="document.updatedAt"
        date-style="short"
        time-style="short"
      />
    </footer>
  </MasonryCard>
</template>
