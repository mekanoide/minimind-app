<script setup lang="ts">
const emit = defineEmits<{
  (e: 'submit', content: string): void
}>()

const { t } = useI18n()
const content = ref('')
const editorRef = useTemplateRef('editor')

/**
 * Handles submission of a new journal entry.
 * Trims whitespace and emits content if non-empty.
 */
function handleSubmit(): void {
  const trimmed = content.value.trim()
  if (!trimmed) return
  emit('submit', trimmed)
  content.value = ''
}

/**
 * Handles keyboard shortcuts for submission.
 * Ctrl+Enter or Cmd+Enter submits the entry.
 */
function handleKeydown(e: KeyboardEvent): void {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault()
    handleSubmit()
  }
}
</script>

<template>
  <footer
    class="sticky bottom-0 z-10 bg-(--ui-bg)/80 backdrop-blur-xl border-t border-(--ui-border) p-4"
    @keydown="handleKeydown"
  >
    <div class="flex gap-2 items-end">
      <div ref="editor" class="flex-1 min-w-0">
        <MarkdownEditor
          v-model="content"
          :placeholder="t('journal.placeholder')"
        />
      </div>
      <UButton
        icon="i-tabler-send-2"
        size="md"
        :aria-label="t('journal.add')"
        :disabled="!content.trim()"
        @click="handleSubmit"
      />
    </div>
  </footer>
</template>
