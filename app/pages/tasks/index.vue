<script setup lang="ts">
import type { TabsItem } from '@nuxt/ui'
import type { Task } from '../../../types/content'
import { useTasksStore } from '../../stores/tasks'
import { useContextsStore } from '../../stores/contexts'
import draggable from 'vuedraggable'
import { useBreakpoints, breakpointsTailwind } from '@vueuse/core'

const breakpoints = useBreakpoints(breakpointsTailwind)
const isDesktop = breakpoints.greaterOrEqual('lg')

definePageMeta({
  layout: false
})

const { t } = useI18n()

const tasksStore = useTasksStore()
const contextsStore = useContextsStore()

const isShowingQuickTask = ref<boolean>(false)
const isDragging = ref<boolean>(false)
const isCompletedTasksVisible = ref<boolean>(true)

const items = [
  {
    label: t('tasks.pending'),
    slot: 'pending' as const
  },
  {
    label: t('tasks.completed'),
    slot: 'completed' as const
  }
] satisfies TabsItem[]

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
    <NuxtLayout name="default">
      <DashboardHeader :title="$t('tasks.title')">
        <template #right>
          <UButton
            v-if="isDesktop"
            :label="$t('tasks.add')"
            size="xl"
            icon="i-tabler-circle-plus"
            class="px-6"
            @click="handleAddTask"
          />
        </template>
      </DashboardHeader>
      <!-- Pending tasks -->
      <UTabs
        :items="items"
        variant="link"
        size="xl"
        :ui="{ trigger: 'grow' }"
        class="w-full"
      >
        <template #pending>
          <section>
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
        </template>
        <template #completed>
          <section>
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
          </section>
        </template>
      </UTabs>
      <!-- Quick task creation dialog -->
      <AdaptativeDialog
        v-model="isShowingQuickTask"
        dismissable
        @close="handleCloseQuickTask"
      >
        <QuickTask @close="handleCloseQuickTask" />
      </AdaptativeDialog>
      <template #button>
        <AddButton
          v-if="!isDesktop && !isShowingQuickTask"
          :aria-label="$t('tasks.add')"
          @add="handleAddTask"
        />
      </template>
    </NuxtLayout>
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
