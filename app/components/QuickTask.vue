<script setup lang="ts">
import type { Priority } from '../../types/content'
import { useTasksStore } from '../stores/tasks'

const title = ref<string>('')
const date = ref<number | undefined>()
const priority = ref<Priority | null>(null)
const tasksStore = useTasksStore()

const titleInputRef = useTemplateRef('titleInputRef')

const emit = defineEmits<{
  (e: 'close'): void
}>()

async function handleCreateTask(): Promise<void> {
  if (title.value.trim()) {
    await tasksStore.addNewTask({
      title: title.value,
      dueDate: date.value || undefined,
      priority: priority.value || null
    })
    title.value = ''
    date.value = undefined
    priority.value = null
  }
}

function handleCloseTask(): void {
  title.value = ''
  emit('close')
}
</script>

<template>
  <section>
    <UForm class="grid gap-4">
      <UInput
        ref="titleInputRef"
        v-model="title"
        class="flex-1"
        type="text"
        size="xl"
        :autofocus="true"
        :placeholder="$t('tasks.new_task_placeholder')"
        @keydown.enter.prevent="handleCreateTask"
      />
      <div class="flex gap-2 items-center">
        <DeadlinePicker v-model="date" @click.stop />
        <PrioritySelector v-model="priority" @click.stop />
      </div>
      <footer
        class="flex gap-2 pt-4 border-t border-neutral-900/10 dark:border-neutral-100/10"
      >
        <UButton
          color="primary"
          size="xl"
          type="button"
          :disabled="!title"
          @mousedown.prevent
          @click.stop="handleCreateTask"
        >
          {{ $t('tasks.add') }}
        </UButton>
        <UButton
          variant="outline"
          color="neutral"
          size="xl"
          @click="handleCloseTask"
        >
          {{ $t('cancel') }}
        </UButton>
      </footer>
    </UForm>
  </section>
</template>
