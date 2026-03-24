<script setup lang="ts">
import { marked } from 'marked'
import type { JournalEntry } from '../../types/content'

const { locale } = useI18n()

const { entry, isEditing } = defineProps<{
  entry: JournalEntry
  isEditing: boolean
}>()

const emit = defineEmits<{
  click: []
  'update:content': [content: string]
  submit: []
  cancel: []
  delete: []
}>()

const content = defineModel<string>('content')

/**
 * Renders markdown content to HTML.
 * @param markdown - Raw markdown string
 * @returns Rendered HTML string
 */
function renderMarkdown(markdown: string): string {
  const html = marked.parse(markdown, { async: false }) as string
  return html.replace(/>\n+</g, '><')
}

/**
 * Submits the current changes and exits edit mode.
 */
function handleSubmitChanges(): void {
  emit('submit')
}

/**
 * Cancels the current edition and reverts to the original content.
 */
function handleCancelEdition(): void {
  emit('cancel')
}

/**
 * Deletes the current journal entry.
 */
function handleDeleteEntry(): void {
  emit('delete')
}

watch(content, (value) => {
  if (value !== undefined) {
    emit('update:content', value)
  }
})
</script>

<template>
  <article class="flex gap-8 py-2 items-baseline group">
    <NuxtTime
      class="text-muted pt-1 shrink-0 w-12 tabular-nums"
      :datetime="new Date(entry.createdAt)"
      :locale="locale"
      hour="2-digit"
      minute="2-digit"
    />

    <!-- Read mode -->
    <div v-if="!isEditing" class="flex-1">
      <div
        class="tiptap ProseMirror prose min-h-8"
        @click="emit('click')"
        v-html="renderMarkdown(entry.content || '')"
      />
    </div>

    <!-- Edit mode -->
    <div v-else class="flex-1 min-w-0">
      <MarkdownEditor
        v-model="content"
        class="min-h-8"
        :placeholder="$t('journal.placeholder')"
      />
      <footer
        class="flex gap-2 items-center justify-between border-b border-muted py-4"
      >
        <div class="flex gap-2">
          <UButton
            color="primary"
            :label="$t('finish_editing')"
            @click="handleSubmitChanges"
          />
          <UButton
            variant="outline"
            color="neutral"
            :label="$t('cancel')"
            @click="handleCancelEdition"
          />
        </div>
        <UButton
          variant="ghost"
          color="neutral"
          icon="i-tabler-trash"
          :aria-label="$t('delete')"
          @click="handleDeleteEntry"
        />
      </footer>
    </div>

    <!-- Delete button -->
    <!--     <UButton
      variant="ghost"
      color="neutral"
      icon="i-tabler-trash"
      size="xs"
      class="opacity-0 group-hover:opacity-100 shrink-0 transition-opacity"
      :aria-label="$t('delete')"
      @click.stop="emit('delete')"
    /> -->
  </article>
</template>
