<script setup lang="ts">
import type { Task } from '../../types/content'
import { useTasksStore } from '../stores/tasks'

const tasksStore = useTasksStore()

// Component props definition
const { task } = defineProps<{
  task: Task
}>()

// Computed property for task completion status with transition handling
/* const isCompleted = computed({
  get: () => task.completed,
  set: async (value) => {
    await tasksStore.updateTask({ ...toRaw(task), completed: value })
  }
}) */

const completed = computed({
  get: () => task.completed,
  set: async (value) => {
    await tasksStore.updateTask({ ...toRaw(task), completed: value })
  }
})

const priorityIcon = computed(() => {
  if (task.priority === 'high') return 'i-tabler-flame'
  return 'i-tabler-zzz'
})

const priorityColor = computed(() => {
  if (task.priority === 'high') return 'text-primary'
  return 'text-neutral-500'
})

function handleEditTask() {
  navigateTo(`/tasks/${task.id}`)
}
</script>

<template>
  <div
    class="flex items-start gap-4 border-b border-neutral-900/10 dark:border-neutral-100/10 py-4 last:border-b-0 select-none"
  >
    <!-- Task card container -->
    <TaskProgress v-model="completed" />
    <div class="flex-1 cursor-pointer" @click="handleEditTask">
      <!-- Task content section -->
      <div class="flex-1">
        <!-- Task title with conditional styling for completed tasks -->
        <p
          :class="{
            'line-through text-gray-400 dark:text-gray-500':
              task.completed === true
          }"
        >
          {{ task.title }}
        </p>
        <!-- Task metadata -->
        <div
          v-if="
            task.description ||
            task.dueDate ||
            task.priority === 'high' ||
            task.priority === 'low'
          "
          class="flex items-center gap-2 mt-2"
        >
          <UIcon
            v-if="task.description"
            name="i-tabler-align-left"
            class="text-neutral-500"
          />
          <DateTag v-if="task.dueDate" :date="task.dueDate" />
          <UIcon
            v-if="task.priority === 'high' || task.priority === 'low'"
            :class="priorityColor"
            :name="priorityIcon"
          />
        </div>
        <LabelList v-if="(task.labels ?? []).length > 0" :labels="task.labels ?? []" class="mt-2" />
      </div>
    </div>
  </div>
</template>
