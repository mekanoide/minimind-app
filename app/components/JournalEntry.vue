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
  <article class="flex gap-4 md:gap-8 py-2 items-baseline group">
    <NuxtTime
      class="text-muted pt-1 shrink-0 w-12 tabular-nums"
      :datetime="new Date(entry.createdAt)"
      :locale="locale"
      hour="2-digit"
      minute="2-digit"
    />

    <!-- Read mode -->
    <Transition name="fade" mode="out-in">
      <div v-if="!isEditing" class="flex-1 truncate">
        <div
          class="tiptap prose min-h-8"
          @click="emit('click')"
          v-html="renderMarkdown(entry.content || '')"
        />
      </div>
      <!-- Edit mode -->
      <div v-else class="flex-1 min-w-0 truncate">
        <MarkdownEditor
          v-model="content"
          class="min-h-4 border border-muted px-4 py-2 rounded-3xl"
          :placeholder="$t('journal.placeholder')"
        />
        <footer class="flex gap-2 items-center justify-between mt-2">
          <div class="flex gap-2">
            <UButton
              color="primary"
              variant="solid"
              :label="$t('save')"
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
            variant="outline"
            color="neutral"
            :label="$t('delete')"
            @click="handleDeleteEntry"
          />
        </footer>
      </div>
    </Transition>
  </article>
</template>

<style>
.fade-enter-active,
.fade-leave-active {
  transition: all 240ms ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
