<script setup lang="ts">
const emit = defineEmits<{
  (e: 'submit', content: string): void
  (e: 'close'): void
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

function handleCancel(): void {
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
  <section @keydown="handleKeydown">
    <MarkdownEditor
      v-model="content"
      :placeholder="t('journal.placeholder')"
      autofocus
    />
    <footer v-if="content && content.trim()" class="flex gap-2">
      <UButton
        size="xl"
        :label="t('journal.add')"
        :disabled="!content.trim()"
        @click="handleSubmit"
      />
      <UButton
        size="xl"
        variant="outline"
        color="neutral"
        :label="t('cancel')"
        @click="handleCancel"
      />
    </footer>
  </section>
</template>
