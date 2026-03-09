<script setup lang="ts">
import type { Task } from '../../types/content'
import { useTasksStore } from '../stores/tasks'

const tasksStore = useTasksStore()

const { task } = defineProps<{
  task: Task
}>()

const completed = computed({
  get: () => task.completed,
  set: async (value) => {
    if (value) {
      await tasksStore.moveTaskToColumn(task.id, 'done')
    } else {
      await tasksStore.moveTaskToColumn(task.id, 'pending')
    }
  }
})

/** Returns the icon matching the task priority. */
const priorityIcon = computed(() => {
  if (task.priority === 'high') return 'i-tabler-flame'
  return 'i-tabler-zzz'
})

/** Returns the color class matching the task priority. */
const priorityColor = computed(() => {
  if (task.priority === 'high') return 'text-primary'
  return 'text-neutral-500'
})

/** Navigates to the task detail page. */
function handleEditTask() {
  navigateTo(`/tasks/${task.id}`)
}
</script>

<template>
  <UCard
    variant="subtle"
    class="cursor-pointer select-none"
    :ui="{ body: 'p-3 sm:p-3' }"
    @click="handleEditTask"
  >
    <div class="flex items-start gap-3">
      <TaskProgress v-model="completed" @click.stop />
      <div class="flex-1 min-w-0">
        <p
          class="text-sm truncate"
          :class="{
            'line-through text-gray-400 dark:text-gray-500': task.completed
          }"
        >
          {{ task.title }}
        </p>
        <div
          v-if="task.dueDate || task.priority === 'high' || task.priority === 'low'"
          class="flex items-center gap-2 mt-1"
        >
          <DateTag v-if="task.dueDate" :date="task.dueDate" />
          <UIcon
            v-if="task.priority === 'high' || task.priority === 'low'"
            :class="priorityColor"
            :name="priorityIcon"
          />
        </div>
      </div>
    </div>
  </UCard>
</template>
