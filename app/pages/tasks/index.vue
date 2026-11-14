<script setup lang="ts">
import type { TabsItem } from '@nuxt/ui'
import type { Task } from '../../../types/content'
import { useTasksStore } from '../../stores/tasks'
import { VueDraggable } from 'vue-draggable-plus'

const { isDesktop } = useDeviceType()

definePageMeta({
  layout: false
})

const { t } = useI18n()

const searchStore = useSearchStore()
const tasksStore = useTasksStore()

const isShowingQuickTask = ref<boolean>(false)
const isDragging = ref<boolean>(false)
const labelsStore = useLabelsStore()
// The filter is shared with the sidebar, so both surfaces toggle the same state.
const selectedLabels = computed({
  get: () => labelsStore.selectedLabelIds,
  set: (ids: string[]) => labelsStore.setLabelFilter(ids)
})
const isFilteringByLabels = computed(() => labelsStore.isFiltering)

const isSearching = computed(() => searchStore.searchTerm.length > 0)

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

/**
 * Filters tasks based on current search query or label filters.
 * Returns an object with pending, completed, and all tasks arrays.
 */
const filteredTasks = computed(() => {
  // Search mode: filter all tasks by search term
  if (isSearching.value) {
    const q = searchStore.searchTerm.toLowerCase()
    const results = tasksStore.tasks.filter(
      (task) =>
        task.title?.toLowerCase().includes(q) ||
        task.description?.toLowerCase().includes(q)
    )
    return { pending: [], completed: [], all: results }
  }

  // Normal mode: filter by labels and split by completion status
  const filterByLabels = (tasks: Task[]): Task[] => {
    if (!isFilteringByLabels.value) return tasks
    return tasks.filter((task) =>
      (task.labels ?? []).some((id) => selectedLabels.value.includes(id))
    )
  }

  const pending = filterByLabels(
    [...tasksStore.tasks]
      .filter((task) => task.completed === false)
      .toSorted((a, b) => (a.position ?? 0) - (b.position ?? 0))
  )

  const completed = filterByLabels(
    [...tasksStore.tasks].filter((task) => task.completed === true)
  )

  return { pending, completed, all: [...pending, ...completed] }
})

const pendingTasks = computed({
  get: () => filteredTasks.value.pending,
  set: (value) => tasksStore.updateTaskOrder(value as Task[])
})

const completedTasks = computed({
  get: () => filteredTasks.value.completed,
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

// Update search results count
watch(
  () => filteredTasks.value.all,
  (results) => {
    searchStore.totalMatches = results.length
  }
)
</script>

<template>
  <NuxtLayout name="default">
    <template #subheader>
      <DashboardHeader :title="$t('tasks.title')">
        <template #left>
          <LabelFilterButton v-model="selectedLabels" />
        </template>
        <template #right>
          <UButton
            v-if="isDesktop"
            :label="$t('tasks.add')"
            size="xl"
            icon="i-mingcute-checkbox-line"
            class="px-6"
            @click="handleAddTask"
          />
        </template>
      </DashboardHeader>
    </template>
    <!-- Search results -->
    <div v-if="isSearching" class="space-y-4">
      <div v-if="filteredTasks.all.length > 0">
        <TaskPreview
          v-for="task in filteredTasks.all"
          :key="task.id"
          :task="task"
        />
      </div>
      <EmptyNotice v-else :title="$t('search_no_results')" />
    </div>
    <!-- Pending tasks -->
    <UTabs
      v-else
      :items="items"
      variant="link"
      size="xl"
      :ui="{ trigger: 'grow' }"
      class="w-full"
    >
      <template #pending>
        <section>
          <VueDraggable
            v-if="pendingTasks.length > 0"
            v-model="pendingTasks"
            :animation="200"
            :delay="200"
            ghost-class="ghost"
            chosen-class="chosen"
            @start="handleStartDrag"
            @end="handleEndDrag"
          >
            <TaskPreview
              v-for="task in pendingTasks"
              :key="task.id"
              :task="task"
            />
          </VueDraggable>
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
        icon="i-mingcute-checkbox-line"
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
