<script setup lang="ts">
import type { DateValue } from '@internationalized/date'
import type { DocumentSummary } from '../../types/v6'
import {
  calendarDayToTimestamp,
  filterDocumentsByDays,
  filterDocumentsByType,
  groupDocumentsByDay,
  startOfLocalDay
} from '../utils/document-views'

definePageMeta({
  layout: false
})

const { locale } = useI18n()
const documentsStore = useDocumentsStore()
const { documents } = storeToRefs(documentsStore)

/** Journal owns journal entries only. */
const viewDocuments = computed(() => filterDocumentsByType(documents.value, 'journal'))

const { filteredDocuments, isFiltering } = useFilteredDocuments(viewDocuments)

/** The calendar filter picks whole local days, like the old Journal view. */
const selectedDates = ref<DateValue[] | undefined>([])
const isFilteringByDate = computed(() => (selectedDates.value?.length ?? 0) > 0)

const selectedDays = computed(
  () => new Set((selectedDates.value ?? []).map(calendarDayToTimestamp))
)

/** Days with a result before the calendar narrows them, so the dots stay put. */
const availableDays = computed(
  () => new Set(filteredDocuments.value.map((document) => startOfLocalDay(document.createdAt)))
)

const visibleDocuments = computed(() =>
  isFilteringByDate.value
    ? filterDocumentsByDays(filteredDocuments.value, selectedDays.value)
    : filteredDocuments.value
)

/** The store already orders by creation time, newest first. */
const groups = computed(() => groupDocumentsByDay(visibleDocuments.value))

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
        <template #toolbar>
          <ViewCalendarPicker v-model="selectedDates" :available-days="availableDays" />
        </template>
        <ViewCaptureBar draft-key="feed" type="journal" class="mx-auto max-w-4xl" />
      </ViewHeader>
    </template>

    <div v-if="groups.length > 0" class="mx-auto w-full max-w-4xl">
      <section v-for="group in groups" :key="group.day" class="space-y-2">
        <USeparator :label="groupLabel(group.day)" class="w-full my-4" />
        <ViewFeedEntry
          v-for="document in group.documents"
          :key="document.id"
          :document="document"
          @open="openDocument"
        />
      </section>
    </div>
    <UiEmptyState
      v-else
      :title="isFiltering || isFilteringByDate ? $t('search_no_results') : $t('views.empty')"
    />
  </NuxtLayout>
</template>
