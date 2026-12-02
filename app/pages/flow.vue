<script setup lang="ts">
import type { DocumentSummary } from '../../types/v6'
import { groupDocumentsByDay } from '../utils/document-views'

definePageMeta({
  layout: false
})

const { locale } = useI18n()
const spacesStore = useSpacesStore()
const documentsStore = useDocumentsStore()
const searchStore = useSearchStore()
const { documents } = storeToRefs(documentsStore)

const composer = useTemplateRef<{ focus: () => void }>('composer')
useCaptureShortcut(composer)

const {
  handleSave: handleComposerSave,
  handleClose: handleComposerClose,
  handleExpand: handleExpandNote
} = useDocumentDraftComposer()

/** The store already orders by creation time, newest first. */
const groups = computed(() => groupDocumentsByDay(documents.value))

function groupLabel(day: number): string {
  return new Intl.DateTimeFormat(locale.value, { dateStyle: 'short' }).format(day)
}

function openDocument(document: DocumentSummary): void {
  void navigateTo(`/d/${document.id}`)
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
          draft-key="flow"
          :disabled="spacesStore.isCurrentSpaceReadOnly"
          @save="handleComposerSave"
          @close="handleComposerClose"
          @expand="handleExpandNote"
        />
      </ViewHeader>
    </template>

    <div v-if="groups.length > 0" class="mx-auto" style="width: min(100%, 88ch)">
      <section v-for="group in groups" :key="group.day" class="space-y-2">
        <USeparator :label="groupLabel(group.day)" />
        <ViewFlowEntry
          v-for="document in group.documents"
          :key="document.id"
          :document="document"
          @open="openDocument"
        />
      </section>
    </div>
    <UiEmptyState v-else :title="$t('views.empty')" />
  </NuxtLayout>
</template>
