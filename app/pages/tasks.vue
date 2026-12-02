<script setup lang="ts">
import type { Priority } from '../../types/content'
import type { DocumentSummary } from '../../types/v6'
import { TASK_STATUS_LABEL_KEYS } from '../constants/tasks'
import type { TaskStatus } from '../constants/tasks'

definePageMeta({
  layout: false
})

const spacesStore = useSpacesStore()
const documentsStore = useDocumentsStore()
const searchStore = useSearchStore()
const { documents } = storeToRefs(documentsStore)
const { t } = useI18n()

/** A polite announcement: one move, one message, not one per rendered card. */
const statusMessage = ref('')

const composer = useTemplateRef<{ focus: () => void }>('composer')
useCaptureShortcut(composer)

const {
  handleSave: handleComposerSave,
  handleClose: handleComposerClose,
  handleExpand: handleExpandNote
} = useDocumentDraftComposer()

const isReadOnly = computed(() => spacesStore.isCurrentSpaceReadOnly)

/** A task is a Document with a status; due and priority do not decide it. */
const tasks = computed(() =>
  documents.value.filter((document) => document.status !== null)
)

const selectedTask = ref<DocumentSummary | null>(null)
const isTaskDetailsOpen = ref(false)

function openDocument(document: DocumentSummary): void {
  void navigateTo(`/d/${document.id}`)
}

function openDetails(document: DocumentSummary): void {
  selectedTask.value = document
  isTaskDetailsOpen.value = true
}

async function setStatus(
  document: DocumentSummary,
  status: TaskStatus
): Promise<void> {
  if (isReadOnly.value) return
  await documentsStore.updateDocument(document.id, { status })

  statusMessage.value = ''
  await nextTick()
  statusMessage.value = t('views.moved_to', {
    title: document.title || t('untitled'),
    status: t(TASK_STATUS_LABEL_KEYS[status])
  })
}

function handleDrop(id: string, status: TaskStatus): void {
  const document = documents.value.find((row) => row.id === id)
  if (document) void setStatus(document, status)
}

async function saveDetails(payload: {
  due: number | null
  priority: Priority
}): Promise<void> {
  if (!selectedTask.value || isReadOnly.value) return
  await documentsStore.updateDocument(selectedTask.value.id, payload)
}
</script>

<template>
  <NuxtLayout name="default">
    <template #subheader>
      <ViewHeader>
        <DocumentComposer
          ref="composer"
          v-show="!searchStore.isOpen"
          class="mb-2"
          :content-placeholder="$t('dashboard.add_placeholder')"
          :title-placeholder="$t('title_placeholder')"
          draft-key="tasks"
          :disabled="isReadOnly"
          @save="handleComposerSave"
          @close="handleComposerClose"
          @expand="handleExpandNote"
        />
      </ViewHeader>
    </template>

    <ViewKanbanBoard
      v-if="tasks.length > 0"
      :documents="tasks"
      :readonly="isReadOnly"
      @open="openDocument"
      @details="openDetails"
      @status="setStatus"
      @drop="handleDrop"
    />
    <UiEmptyState v-else :title="$t('views.empty')" />

    <p class="sr-only" role="status">{{ statusMessage }}</p>

    <ViewTaskDetailsDialog
      v-if="selectedTask"
      v-model="isTaskDetailsOpen"
      :document="selectedTask"
      @save="saveDetails"
    />
  </NuxtLayout>
</template>
