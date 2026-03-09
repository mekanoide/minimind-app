<script setup lang="ts">
import type { Progress, Task } from '../../types/content'
import { useTasksStore } from '../stores/tasks'
import draggable from 'vuedraggable'

const tasksStore = useTasksStore()

const props = defineProps<{
  title: string
  columnKey: Progress
}>()

/** Reactive list of tasks for this column, bound to the store computed. */
const columnTasks = computed({
  get: () => tasksStore.kanbanColumns[props.columnKey],
  set: (value: Task[]) => {
    tasksStore.updateKanbanColumnOrder(value)
  }
})

/** Returns the count of tasks in this column. */
const taskCount = computed(() => columnTasks.value.length)

/**
 * Handles a task being added to this column from another column via drag-and-drop.
 * Updates the task's progress (and completed flag via the store).
 */
function handleChange(event: { added?: { element: Task } }) {
  if (event.added) {
    tasksStore.moveTaskToColumn(event.added.element.id, props.columnKey)
  }
}
</script>

<template>
  <section class="flex flex-col gap-2">
    <header class="flex items-center justify-between px-2 py-1">
      <h3 class="text-sm font-semibold text-neutral-500">
        {{ title }}
      </h3>
      <span class="text-xs text-neutral-400">{{ taskCount }}</span>
    </header>
    <draggable
      v-model="columnTasks"
      :animation="200"
      :delay="200"
      group="kanban"
      ghost-class="ghost"
      chosen-class="chosen"
      item-key="id"
      class="flex flex-col gap-1 min-h-24"
      @change="handleChange"
    >
      <template #item="{ element: task }">
        <div data-draggable>
          <KanbanCard :task="task" />
        </div>
      </template>
    </draggable>
    <EmptyNotice
      v-if="taskCount === 0"
      :title="$t('tasks.kanban.no_tasks_in_column')"
    />
  </section>
</template>

<style scoped>
.ghost {
  opacity: 0.5;
}

.chosen {
  color: var(--ui-primary);
}
</style>
