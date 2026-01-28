<script setup lang="ts">
import { set } from 'zod'
import { useTasksStore } from '../stores/tasks'

const title = ref<string>('')
const date = ref<number | undefined>()
const tasksStore = useTasksStore()

const titleInputRef = useTemplateRef('titleInputRef')

const emit = defineEmits<{
  (e: 'created' | 'close'): void
}>()

async function handleCreateTask(): Promise<void> {
  if (title.value.trim()) {
    await tasksStore.addNewTask({
      title: title.value,
      dueDate: date.value || undefined
    })
    title.value = ''
  }
  setTimeout(() => titleInputRef.value?.inputRef?.focus(), 300)
}

function handleCloseTask(): void {
  title.value = ''
  emit('close')
}

/* const expandButtonText = computed(() => {
  return isExpanded.value ? $t('collapse') : $t('expand')
})

function toggleExpandedView() {
  isExpanded.value = !isExpanded.value
} */
</script>

<template>
  <section>
    <UForm
      class="grid gap-4"
      @submit.prevent="handleCreateTask"
    >
      <UInput
        ref="titleInputRef"
        v-model="title"
        class="flex-1"
        type="text"
        size="xl"
        :autofocus="true"
        :placeholder="$t('tasks.new_task_placeholder')"
      />
      <div>
        <DatePicker
          v-model="date"
          @click.stop
        />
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
