<script setup lang="ts">
import type { ProjectedDocument } from '../services/document-projection'

definePageMeta({
  layout: false
})

const { t } = useI18n()
const contextsStore = useContextsStore()
const searchStore = useSearchStore()
const { documents } = useDocumentFeed()
const {
  handleSave: handleComposerSave,
  handleClose: handleComposerClose,
  handleExpand: handleExpandNote
} = useNoteDraftComposer()

const selected = ref<ProjectedDocument | null>(null)
const isViewerOpen = ref(false)

const filteredDocuments = computed(() => {
  const query = searchStore.searchTerm.trim().toLowerCase()
  if (!query) return documents.value
  return documents.value.filter(
    (document) =>
      document.title.toLowerCase().includes(query) ||
      document.body.toLowerCase().includes(query)
  )
})

watch(
  () => filteredDocuments.value.length,
  (matches) => {
    searchStore.totalMatches = matches
  },
  { immediate: true }
)

async function openDocument(document: ProjectedDocument): Promise<void> {
  switch (document.sourceTable ?? 'notes') {
    case 'tasks':
      await navigateTo(`/tasks/${document.id}`)
      return
    case 'lists':
      await navigateTo(`/lists/${document.id}`)
      return
    case 'entries':
      selected.value = document
      isViewerOpen.value = true
      return
    default:
      await navigateTo(`/notes/${document.id}`)
  }
}
</script>

<template>
  <NuxtLayout name="default">
    <template #subheader>
      <DashboardHeader :title="$t('dashboard.title')" />
      <DashboardComposer
        v-show="!searchStore.isOpen"
        class="mb-2"
        :content-placeholder="$t('dashboard.add_placeholder')"
        :title-placeholder="$t('title_placeholder')"
        draft-key="dashboard"
        :disabled="contextsStore.isCurrentContextReadOnly"
        @save="handleComposerSave"
        @close="handleComposerClose"
        @expand="handleExpandNote"
      />
    </template>

    <CardContainer v-if="filteredDocuments.length > 0">
      <DocumentCard
        v-for="document in filteredDocuments"
        :key="document.id"
        :document="document"
        @open="openDocument"
      />
    </CardContainer>
    <EmptyNotice v-else :title="$t('dashboard.empty')" />

    <DocumentViewerDialog
      v-model="isViewerOpen"
      :document="selected"
    />
  </NuxtLayout>
</template>
