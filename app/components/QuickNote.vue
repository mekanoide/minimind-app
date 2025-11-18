<script setup lang="ts">
import { useNotesStore } from '../stores/notes'

const { t } = useI18n()
const { getTodayString } = useUseDate()

const content = ref<string>('')
const notesStore = useNotesStore()

const emit = defineEmits<{
  (e: 'created' | 'cancelled'): void
}>()

async function handleCreateTask() {
  if (content.value.trim()) {
    await notesStore.addNewNote({
      title: `${t('notes.new')} ${getTodayString()}`,
      content: content.value
    })
    content.value = ''
    emit('created')
  }
}
</script>

<template>
  <section class="py-2">
    <UForm
      class="flex items-center gap-2"
      @submit.prevent="handleCreateTask"
    >
      <UInput
        v-model="content"
        class="flex-1"
        type="text"
        size="xl"
        :autofocus="true"
        :placeholder="$t('notes.new_note_placeholder')"
      />
    </UForm>
  </section>
</template>
