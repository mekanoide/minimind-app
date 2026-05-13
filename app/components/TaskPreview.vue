<script setup lang="ts">
import type { Task } from '../../types/content'

const { t } = useI18n()
const { isDesktop } = useDeviceType()
const tasksStore = useTasksStore()

const { task } = defineProps<{
  task: Task
}>()

const { isShowingLabels, localLabels, handleManageLabels, handleDelete, handleMoveToAnotherContext } =
  usePreviewItem({
    entityType: 'tasks',
    getId: () => task.id,
    getLabels: () => task.labels,
    deletedTitle: t('tasks.deleted'),
    onLabelsUpdate: (labels) => tasksStore.updateTask({ ...toRaw(task), labels }),
    onDelete: () => tasksStore.removeTask(task.id),
    onRestore: () => tasksStore.restoreTask(task.id),
  })

const completed = computed({
  get: () => task.completed,
  set: async (value) => {
    await tasksStore.updateTask({ ...toRaw(task), completed: value })
  }
})

const contextMenuItems = computed(() => [
  {
    label: t('manage_labels'),
    icon: 'i-mingcute-tag-line',
    onClick: handleManageLabels
  },
  {
    label: t('move_to_another_context'),
    icon: 'i-mingcute-forward-2-line',
    onClick: handleMoveToAnotherContext
  },
  {
    label: t('tasks.delete'),
    icon: 'i-mingcute-delete-line',
    onClick: handleDelete
  }
])

const priorityIcon = computed(() => {
  if (task.priority === 'high') return 'i-mingcute-fire-line'
  return 'i-mingcute-sleep-line'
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
  <UContextMenu :disabled="!isDesktop" :items="contextMenuItems">
    <div
      class="flex items-start gap-4 border-b border-neutral-900/10 dark:border-neutral-100/10 py-4 last:border-b-0 select-none"
    >
      <TaskProgress v-model="completed" />
      <div class="flex-1 cursor-pointer" @click="handleEditTask">
        <div class="flex-1">
          <p
            :class="{
              'line-through text-gray-400 dark:text-gray-500':
                task.completed === true
            }"
          >
            {{ task.title }}
          </p>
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
              name="i-mingcute-align-left-line"
              class="text-neutral-500"
            />
            <DateTag v-if="task.dueDate" :date="task.dueDate" />
            <UIcon
              v-if="task.priority === 'high' || task.priority === 'low'"
              :class="priorityColor"
              :name="priorityIcon"
            />
          </div>
          <LabelList
            v-if="(task.labels ?? []).length > 0"
            :labels="task.labels ?? []"
            class="mt-2"
          />
        </div>
      </div>
    </div>
  </UContextMenu>
  <ResponsiveDialog v-model="isShowingLabels">
    <LabelSelector v-model="localLabels" />
  </ResponsiveDialog>
</template>
