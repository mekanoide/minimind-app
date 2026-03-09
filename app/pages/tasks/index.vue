<script setup lang="ts">
import type { TabsItem } from '@nuxt/ui'
import type { Task } from '../../../types/content'
import { useTasksStore } from '../../stores/tasks'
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

const isKanbanMode = computed(() => contextsStore.currentTasksProgressMode === 'kanban')

const isShowingQuickTask = ref<boolean>(false)
const isDragging = ref<boolean>(false)
const selectedLabels = ref<string[]>([])
const isFilteringByLabels = computed(() => selectedLabels.value.length > 0)

const searchQuery = ref('')
const isSearching = computed(() => searchQuery.value.length > 0)
const searchResults = computed(() => {
  const q = searchQuery.value.toLowerCase()
  return tasksStore.tasks.filter(
    (task) =>
      task.title?.toLowerCase().includes(q) ||
      task.description?.toLowerCase().includes(q)
  )
})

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

function filterByLabels(tasks: Task[]): Task[] {
  if (!isFilteringByLabels.value) return tasks
  return tasks.filter((task) =>
    (task.labels ?? []).some((id) => selectedLabels.value.includes(id))
  )
}

const pendingTasks = computed({
  get: () =>
    filterByLabels(
      [...tasksStore.tasks]
        .filter((task) => task.completed === false)
        .toSorted((a, b) => (a.position ?? 0) - (b.position ?? 0))
    ),
  set: (value) => tasksStore.updateTaskOrder(value as Task[])
})

const completedTasks = computed({
  get: () =>
    filterByLabels(
      [...tasksStore.tasks].filter((task) => task.completed === true)
    ),
  set: (value) => tasksStore.updateTaskOrder(value as Task[])
})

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
</script>

<template>
  <NuxtLayout name="default">
    <DashboardHeader :title="$t('tasks.title')">
      <template #left>
        <SearchBar v-model="searchQuery" />
        <LabelFilterButton v-model="selectedLabels" />
        <ViewModeToggle />
      </template>
      <template #right>
        <UButton
          v-if="isDesktop"
          :label="$t('tasks.add')"
          size="xl"
          icon="i-tabler-checkbox"
          class="px-6"
          @click="handleAddTask"
        />
      </template>
    </DashboardHeader>
    <!-- Search results -->
    <div v-if="isSearching" class="space-y-4">
      <div v-if="searchResults.length > 0">
        <TaskPreview
          v-for="task in searchResults"
          :key="task.id"
          :task="task"
        />
      </div>
      <EmptyNotice v-else :title="$t('search_no_results')" />
    </div>
    <!-- Kanban view -->
    <KanbanBoard v-else-if="isKanbanMode" />
    <!-- List view -->
    <UTabs
      v-else
      :items="items"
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
              <div data-draggable>
                <TaskPreview :task="task" :index="index" />
              </div>
            </template>
          </draggable>
          <EmptyNotice
            v-else
            class="mt-4"
            :title="$t('tasks.no_pending_tasks')"
          />
        </section>
      </template>
      <template #completed>
        <section>
          <ul v-if="completedTasks.length > 0">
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
            class="mt-4"
            :title="$t('tasks.no_completed_tasks')"
          />
        </section>
      </template>
    </UTabs>
    <!-- Quick task creation dialog -->
    <ResponsiveDialog
      v-model="isShowingQuickTask"
      @close="handleCloseQuickTask"
    >
      <QuickTask @close="handleCloseQuickTask" />
    </ResponsiveDialog>
    <template #button>
      <AddButton
        v-if="!isDesktop"
        icon="i-tabler-checkbox"
        :label="$t('tasks.add')"
        @add="handleAddTask"
      />
    </template>
  </NuxtLayout>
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
