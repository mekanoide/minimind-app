<script setup lang="ts">
const emit = defineEmits<{
  (e: 'submit', content: string): void
}>()

const { t } = useI18n()
const content = ref('')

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
  <section
    class="sticky bottom-0 z-10 bg-(--ui-bg)/80 backdrop-blur-xl border-t border-muted py-4 mt-4"
    @keydown="handleKeydown"
  >
    <MarkdownEditor
      v-model="content"
      :placeholder="t('journal.placeholder')"
      class="ml-16 md:ml-20 py-2"
    />
    <footer class="ml-16 md:ml-20">
      <UButton
        size="xl"
        :label="t('journal.add')"
        :disabled="!content.trim()"
        @click="handleSubmit"
      />
    </footer>
  </section>
</template>
