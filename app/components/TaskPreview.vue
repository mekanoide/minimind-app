<script setup lang="ts">
import type { Task } from '../../types/content'
import { useTasksStore } from '../stores/tasks'

const { t } = useI18n()
const { isDesktop } = useDeviceType()

const tasksStore = useTasksStore()
const contextsStore = useContextsStore()

const { task } = defineProps<{
  task: Task
}>()

const isShowingLabels = ref(false)
const localLabels = ref<string[]>([])

const completed = computed({
  get: () => task.completed,
  set: async (value) => {
    await tasksStore.updateTask({ ...toRaw(task), completed: value })
  }
})

const contextMenuItems = [
  {
    label: t('manage_labels'),
    icon: 'i-tabler-tag',
    onClick: () => handleManageLabels()
  },
  {
    label: t('move_to_another_context'),
    icon: 'i-tabler-arrow-right-to-arc',
    onClick: () => handleMoveToAnotherContext()
  },
  {
    label: t('tasks.delete'),
    icon: 'i-tabler-trash',
    onClick: () => handleDelete()
  }
]

const priorityIcon = computed(() => {
  if (task.priority === 'high') return 'i-tabler-flame'
  return 'i-tabler-zzz'
})

const priorityColor = computed(() => {
  if (task.priority === 'high') return 'text-primary'
  return 'text-neutral-500'
})

function handleManageLabels() {
  localLabels.value = [...(task.labels || [])]
  isShowingLabels.value = true
}

watch(isShowingLabels, (showing) => {
  if (!showing) {
    tasksStore.updateTask({ ...toRaw(task), labels: [...localLabels.value] })
  }
})

function handleMoveToAnotherContext() {
  contextsStore.openContextSwitcherForMove('tasks', [task.id])
}

async function handleDelete() {
  await tasksStore.removeTask(task.id)

  const toast = useToast()
  const toastInstance = toast.add({
    title: t('tasks.deleted'),
    icon: 'i-tabler-trash',
    duration: 5000,
    actions: [
      {
        label: t('undo'),
        onClick: async () => {
          if (!task) return
          await tasksStore.restoreTask(task.id)
          toast.remove(toastInstance.id)
        }
      }
    ]
  })
}

function handleEditTask() {
  navigateTo(`/tasks/${task.id}`)
}
</script>

<template>
  <UContextMenu v-if="isDesktop" :items="contextMenuItems">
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
  </UContextMenu>
  <div
    v-else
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
  <ResponsiveDialog v-model="isShowingLabels">
    <LabelSelector v-model="localLabels" />
  </ResponsiveDialog>
</template>
