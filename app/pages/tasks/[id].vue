<script setup lang="ts">
import type { Task } from '../../../types/content'
import { useTasksStore } from '../../stores/tasks'

definePageMeta({
  layout: 'headerless'
})

const route = useRoute()
const tasksStore = useTasksStore()
const contextsStore = useContextsStore()

const { t } = useI18n()
const searchStore = useSearchStore()
const task = ref<Task | null>(null)
const isShowingMenu = ref<boolean>(false)
const isShowingLabels = ref<boolean>(false)
const isInitialLoad = ref<boolean>(true)

const menuItems = [
  {
    label: t('tasks.export'),
    icon: 'i-tabler-download',
    onClick: handleExport
  },
  {
    label: t('move_to_another_context'),
    icon: 'i-tabler-arrow-left-from-arc',
    onClick: handleMoveToAnotherContext
  },
  {
    label: t('tasks.delete'),
    icon: 'i-tabler-trash',
    onClick: handleDelete
  }
]

async function updateTask() {
  if (!task.value || !task.value.id) return

  const taskUpdates = toRaw(task.value)
  await tasksStore.updateTask(taskUpdates)
}

function handleExport() {
  // TODO: implement export
}

function handleMoveToAnotherContext() {
  if (!task.value) return
  contextsStore.openContextSwitcherForMove('tasks', [task.value.id])
}

function handleBack() {
  navigateTo('/tasks')
}

async function handleDelete() {
  if (!task.value) return

  await tasksStore.removeTask(task.value.id)
  navigateTo('/tasks')

  const toast = useToast()
  const toastInstance = toast.add({
    title: t('tasks.deleted'),
    icon: 'i-tabler-trash',
    duration: 5000,
    actions: [
      {
        label: t('undo'),
        onClick: async () => {
          if (!task.value) return
          await tasksStore.restoreTask(task.value.id)
          toast.remove(toastInstance.id)
        }
      }
    ]
  })
}

onMounted(async () => {
  const taskId = route.params.id as string
  task.value = await tasksStore.getTaskById(taskId)
})

// Observe changes in description, title and deadline
watchDebounced(
  task,
  () => {
    if (isInitialLoad.value) {
      isInitialLoad.value = false
      console.log('Initial load finished')
      return
    }
    updateTask()
  },
  {
    deep: true,
    debounce: 500
  }
)
</script>

<template>
  <article>
    <Transition name="slide-up">
      <DocumentHeader v-if="!searchStore.isOpen">
        <template #left>
          <UButton
            color="neutral"
            variant="ghost"
            icon="i-tabler-arrow-left"
            :aria-label="$t('back')"
            :ui="{ base: 'text-current hover:bg-white/20' }"
            @click="handleBack"
          />
          <EditableTextField
            v-if="task"
            v-model="task.title"
            class="font-bold flex-1"
            :aria-label="$t('title_label')"
            :placeholder="$t('title_placeholder')"
            tag="h1"
          />
        </template>
        <template #right>
          <UButton
            variant="ghost"
            color="neutral"
            icon="i-tabler-search"
            class="text-inherit"
            :aria-label="$t('document_search.open')"
            @click="searchStore.open()"
          />
          <!--           <UButton
            variant="ghost"
            color="neutral"
            icon="i-tabler-tag"
            class="text-inherit"
            :aria-label="$t('manage_labels')"
            @click="isShowingLabels = true"
          /> -->
          <ResponsiveMenu v-model="isShowingMenu" :items="menuItems">
            <UButton
              variant="ghost"
              color="neutral"
              class="text-inherit"
              icon="i-tabler-dots-vertical"
              :aria-label="$t('open_menu')"
            />
          </ResponsiveMenu>
        </template>
        <ResponsiveDialog v-model="isShowingLabels">
          <LabelSelector v-if="task" v-model="task.labels" />
        </ResponsiveDialog>
      </DocumentHeader>
      <DocumentSearchBar v-else />
    </Transition>
    <div
      v-if="task"
      class="sticky top-0 mt-18 z-20 py-4 px-4 flex gap-2 items-center bg-default mx-auto overflow-x-auto"
      style="width: min(100%, 80ch)"
    >
      <DeadlinePicker v-model="task.dueDate" class="justify-self-start" />
      <PrioritySelector v-model="task.priority" />
    </div>
    <div
      v-if="task"
      class="z-10 max-w-3xl mx-auto px-4"
      style="width: min(100%, 80ch)"
    >
      <MarkdownEditor
        v-model="task.description"
        :placeholder="$t('description_placeholder')"
      />
      <!-- 
          <UTextarea
            v-model="task.description"
            variant="outline"
            size="xl"
            class="w-full"
            autoresize
            :rows="4"
            :maxrows="12"
            :placeholder="$t('description_placeholder')"
          />
 -->
    </div>
  </article>
</template>

<style scoped>
article::before {
  content: '';
  display: block;
  position: fixed;
  inset: 0 0 auto 0;
  width: 100%;
  height: 0.5rem;
  background-color: var(--ui-primary);
  z-index: 10;
}
</style>
