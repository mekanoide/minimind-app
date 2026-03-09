<script setup lang="ts">
import type { Priority } from '../../types/content'
import { useTasksStore } from '../stores/tasks'

const title = ref<string>('')
const date = ref<number | undefined>()
const priority = ref<Priority | null>(null)
const tasksStore = useTasksStore()
const contextsStore = useContextsStore()

const titleInputRef = useTemplateRef('titleInputRef')

const emit = defineEmits<{
  (e: 'created' | 'close'): void
}>()

async function handleCreateTask(): Promise<void> {
  if (title.value.trim()) {
    const defaultProgress = contextsStore.currentTasksProgressMode === 'kanban' ? 'pending' : null
    await tasksStore.addNewTask({
      title: title.value,
      dueDate: date.value || undefined,
      priority: priority.value || null,
      progress: defaultProgress
    })
    title.value = ''
    date.value = undefined
    priority.value = null
  }
  setTimeout(() => titleInputRef.value?.inputRef?.focus(), 300)
}

function handleCloseTask(): void {
  title.value = ''
  emit('close')
}
</script>

<template>
  <section>
    <UForm class="grid gap-4" @submit.prevent="handleCreateTask">
      <UInput
        ref="titleInputRef"
        v-model="title"
        class="flex-1"
        type="text"
        size="xl"
        :autofocus="true"
        :placeholder="$t('tasks.new_task_placeholder')"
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
          type="submit"
          :disabled="!title"
          @click.stop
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
