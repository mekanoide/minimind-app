<script setup lang="ts">
import { marked } from 'marked'
import type { JournalEntry } from '../../types/content'

const props = defineProps<{
  entry: JournalEntry
  isEditing: boolean
}>()

const emit = defineEmits<{
  (e: 'click'): void
  (e: 'update:content', content: string): void
  (e: 'delete'): void
}>()

const content = defineModel<string>('content')

/**
 * Formats entry timestamp as HH:MM.
 * @param timestamp - Unix timestamp in milliseconds
 * @returns Formatted time string
 */
function formatTime(timestamp: number): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit'
  }).format(new Date(timestamp))
}

/**
 * Renders markdown content to HTML.
 * @param markdown - Raw markdown string
 * @returns Rendered HTML string
 */
function renderMarkdown(markdown: string): string {
  return marked.parse(markdown, { async: false }) as string
}

watch(content, (value) => {
  if (value !== undefined) {
    emit('update:content', value)
  }
})
</script>

<template>
  <article class="group relative flex gap-3 py-2">
    <time
      class="text-xs text-(--ui-text-dimmed) pt-1 shrink-0 w-12 tabular-nums"
      :datetime="new Date(props.entry.createdAt).toISOString()"
    >
      {{ formatTime(props.entry.createdAt) }}
    </time>

    <!-- Read mode -->
    <div
      v-if="!isEditing"
      class="prose prose-sm flex-1 cursor-pointer min-w-0"
      @click="emit('click')"
      v-html="renderMarkdown(props.entry.content || '')"
    />

    <!-- Edit mode -->
    <div v-else class="flex-1 min-w-0">
      <MarkdownEditor
        v-model="content"
        :placeholder="$t('journal.placeholder')"
      />
    </div>

    <!-- Delete button -->
    <UButton
      variant="ghost"
      color="neutral"
      icon="i-tabler-trash"
      size="xs"
      class="opacity-0 group-hover:opacity-100 shrink-0 transition-opacity"
      :aria-label="$t('delete')"
      @click.stop="emit('delete')"
    />
  </article>
</template>
