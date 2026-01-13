<script setup lang="ts">
import type { Task } from '../../types/content'
import { useTasksStore } from '../stores/tasks'

const tasksStore = useTasksStore()

// Component props definition
const props = defineProps<{
  task: Task
  index: number
}>()

// Computed property for task completion status with transition handling
/* const isCompleted = computed({
  get: () => props.task.completed,
  set: async (value) => {
    await tasksStore.updateTask({ ...toRaw(props.task), completed: value })
  }
}) */

const progress = computed({
  get: () => props.task.progress,
  set: async (value) => {
    await tasksStore.updateTask({ ...toRaw(props.task), progress: value })
  }
})

function handleEditTask() {
  navigateTo(`/tasks/${props.task.id}`)
}
</script>

<template>
  <div
    class="flex items-start gap-2 border-b border-neutral-900/10 dark:border-neutral-200/10 py-4 last:border-b-0"
  >
    <!-- Task card container -->
    <TaskProgress v-model="progress" />
    <div
      class="flex-1 cursor-pointer"
      @click="handleEditTask"
    >
      <!-- Task content section -->
      <div class="flex-1">
        <!-- Task title with conditional styling for completed tasks -->
        <p
          :class="{
            'line-through text-gray-400 dark:text-gray-500':
              task.progress === 'completed'
          }"
        >
          {{ task.title }}
        </p>
        <!-- Task description (optional) with conditional styling -->
        <div
          v-if="task.description || task.dueDate"
          class="flex items-center gap-2 mt-2"
        >
          <UIcon
            v-if="task.description"
            name="i-tabler-align-left"
            class="text-neutral-500"
          />
          <!-- Task due date -->
          <DateTag
            v-if="task.dueDate"
            :date="task.dueDate"
          />
        </div>
      </div>
    </div>
  </div>
</template>
