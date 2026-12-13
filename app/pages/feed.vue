<script setup lang="ts">
import type { DocumentSummary } from '../../types/v6'
import { groupDocumentsByDay } from '../utils/document-views'

definePageMeta({
  layout: false
})

const { locale } = useI18n()
const documentsStore = useDocumentsStore()
const { documents } = storeToRefs(documentsStore)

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
        <ViewCaptureBar draft-key="feed" class="mb-2" />
      </ViewHeader>
    </template>

    <div v-if="groups.length > 0" class="mx-auto w-full max-w-4xl">
      <section v-for="group in groups" :key="group.day" class="space-y-2">
        <USeparator :label="groupLabel(group.day)" />
        <ViewFeedEntry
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
