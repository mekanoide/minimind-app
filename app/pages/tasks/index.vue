<script setup lang="ts">
import type { Task } from '../../../types/task'
import { useTasksStore } from '../../stores/tasks'
import { useContextsStore } from '../../stores/contexts'
import draggable from 'vuedraggable'

const tasksStore = useTasksStore()
const contextsStore = useContextsStore()

const isShowingQuickTask = ref<boolean>(false)
const isDragging = ref<boolean>(false)
const isCompletedTasksVisible = ref<boolean>(true)

const pendingTasks = computed({
  get: () =>
    [...tasksStore.tasks]
      .filter((task) => task.progress === 'pending')
      .toSorted((a, b) => (a.position ?? 0) - (b.position ?? 0)),
  set: (value) => tasksStore.updateTaskOrder(value as Task[])
})

/* const inProgressTasks = computed({
  get: () =>
    [...tasksStore.tasks].filter((task) => task.progress === 'in-progress'),
  set: (value) => tasksStore.updateTaskOrder(value as Task[])
}) */

const completedTasks = computed({
  get: () =>
    [...tasksStore.tasks].filter((task) => task.progress === 'completed'),
  set: (value) => tasksStore.updateTaskOrder(value as Task[])
})

const iconCompletedTasksVisibility = computed(() => {
  return isCompletedTasksVisible.value ? 'i-tabler-eye' : 'i-tabler-eye-off'
})

function handleCompletedTasksVisibility() {
  isCompletedTasksVisible.value = !isCompletedTasksVisible.value
}
function handleAddTask() {
  isShowingQuickTask.value = true
}

function handleCloseQuickTask() {
  isShowingQuickTask.value = false
}

function handleStartDrag() {
  isDragging.value = true
}

function handleEndDrag() {
  isDragging.value = false
}

watch(
  () => contextsStore.currentContext,
  () => {
    tasksStore.loadTasks()
  },
  { immediate: true }
)
</script>

<template>
  <div>
    <DashboardHeader :title="$t('tasks.title')">
      <template #right>
        <AddButton
          v-if="!isShowingQuickTask"
          :label="$t('tasks.add')"
          icon="i-tabler-checkbox"
          @add="handleAddTask"
        />
      </template>
    </DashboardHeader>
    <!-- Pending tasks -->
    <section class="space-y-2 mb-4">
      <h2 class="text-lg font-semibold">{{ $t('tasks.pending') }}</h2>
      <draggable
        v-if="pendingTasks.length > 0"
        v-model="pendingTasks"
        :animation="200"
        :delay="200"
        ghost-class="ghost"
        chosen-class="chosen"
        item-key="id"
        @start="handleStartDrag"
        @end="handleEndDrag"
      >
        <template #item="{ element: task, index }">
          <TaskPreview
            :task="task"
            :index="index"
          />
        </template>
      </draggable>
      <EmptyNotice
        v-else
        :title="$t('tasks.no_pending_tasks')"
      />
    </section>
    <section class="space-y-2">
      <div class="flex gap-2 items-center">
        <h2 class="text-lg font-semibold">{{ $t('tasks.completed') }}</h2>
        <UButton
          color="neutral"
          variant="ghost"
          size="lg"
          :icon="iconCompletedTasksVisibility"
          :class="{ 'opacity-60': !isCompletedTasksVisible }"
          :aria-label="
            isCompletedTasksVisible
              ? $t('tasks.hide_completed_tasks')
              : $t('tasks.show_completed_tasks')
          "
          @click="handleCompletedTasksVisibility"
        />
      </div>
      <div v-if="isCompletedTasksVisible">
        <ul
          v-if="completedTasks.length > 0"
          class="grid grid-cols-1 gap-4"
        >
          <TaskPreview
            v-for="(task, index) in completedTasks"
            :key="task.id"
            :task="task"
            :index="index"
            @update="tasksStore.updateTask"
          />
        </ul>
        <EmptyNotice
          v-else
          :title="$t('tasks.no_completed_tasks')"
        />
      </div>
    </section>
    <!-- Quick task creation dialog -->
    <AdaptativeDialog
      v-model="isShowingQuickTask"
      dismissable
      @close="handleCloseQuickTask"
    >
      <QuickTask @close="handleCloseQuickTask" />
    </AdaptativeDialog>
  </div>
</template>

<style scoped>
.ghost {
  opacity: 0.5;
}

.chosen {
  color: var(--ui-primary);
}

.task-list-enter-active,
.task-list-leave-active {
  transition: all 300ms ease 100ms;
}

.task-list-enter-from,
.task-list-leave-to {
  opacity: 0;
}
</style>
