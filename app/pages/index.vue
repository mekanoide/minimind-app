<script setup lang="ts">
import type { ProjectedDocument } from '../services/document-projection'

definePageMeta({
  layout: false
})

const { t } = useI18n()
const spacesStore = useSpacesStore()
const searchStore = useSearchStore()
const documentsStore = useDocumentsStore()
const labelsStore = useLabelsStore()
const { documents } = storeToRefs(documentsStore)
const {
  handleSave: handleComposerSave,
  handleClose: handleComposerClose,
  handleExpand: handleExpandNote
} = useDocumentDraftComposer()

const isFilteringContent = computed(
  () => labelsStore.isFiltering || searchStore.searchTerm.trim().length > 0
)

const filteredDocuments = computed(() => {
  const byLabels = labelsStore.isFiltering
    ? documents.value.filter((document) =>
        document.labels.some((id) => labelsStore.selectedLabelIds.includes(id))
      )
    : documents.value

  const query = searchStore.searchTerm.trim().toLowerCase()
  if (!query) return byLabels
  return byLabels.filter(
    (document) =>
      document.title.toLowerCase().includes(query) || document.body.toLowerCase().includes(query)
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
  await navigateTo(`/d/${document.id}`)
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
        :disabled="spacesStore.isCurrentSpaceReadOnly"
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
    <EmptyNotice
      v-else
      :title="isFilteringContent ? $t('search_no_results') : $t('dashboard.empty')"
    />
  </NuxtLayout>
</template>
