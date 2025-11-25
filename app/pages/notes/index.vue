<script setup lang="ts">
import { useNotesStore } from '../../stores/notes'
import { useBreakpoints, breakpointsTailwind } from '@vueuse/core'
import type { SortByOption, SortConfig } from '../../../types/sorting'
import { useContextsStore } from '../../stores/contexts'

const breakpoints = useBreakpoints(breakpointsTailwind)
const isDesktop = breakpoints.greaterOrEqual('lg')

definePageMeta({
  layout: false,
  alias: ['/', '/notes']
})

const { t } = useI18n()

const contextsStore = useContextsStore()
const notesStore = useNotesStore()

async function handleAddNote() {
  const newTitle = `${t('notes.new')} ${new Date().toLocaleString()}`
  try {
    const note = await notesStore.addNewNote(newTitle)
    navigateTo(`/notes/${note?.id}`)
  } catch (error) {
    console.error(error)
  }
}

const sortOptions = [
  {
    label: t('title'),
    value: 'title'
  },
  {
    label: t('created'),
    value: 'creation'
  },
  {
    label: t('last_modified'),
    value: 'modification'
  }
]

const sortConfig = computed({
  get: (): SortConfig => ({
    by: notesStore.sortBy,
    order: notesStore.sortOrder
  }),
  set: (value: SortConfig): void => {
    if (value.by !== notesStore.sortBy) {
      notesStore.setSortBy(value.by as SortByOption)
    }
    if (value.order !== notesStore.sortOrder) {
      notesStore.toggleSortOrder()
    }
  }
})

onMounted(() => {
  notesStore.loadNotes()
  notesStore.loadSortPreferences()
})

watch(
  () => contextsStore.currentContext,
  () => {
    notesStore.loadNotes()
  },
  { immediate: true }
)
</script>

<template>
  <div class="space-y-4">
    <NuxtLayout name="default">
      <DashboardHeader :title="$t('notes.title')">
        <template #left>
          <SortSelector
            v-model="sortConfig"
            :options="sortOptions"
          />
        </template>
        <template #right>
          <UButton
            v-if="isDesktop"
            :label="$t('notes.add')"
            size="xl"
            icon="i-tabler-circle-plus"
            class="px-6"
            @add="handleAddNote"
          />
        </template>
      </DashboardHeader>
      <!-- Notes -->
      <CardContainer v-if="notesStore.notes.length > 0">
        <NotePreview
          v-for="note in notesStore.sortedNotes"
          :key="note.id"
          :note="note"
        />
      </CardContainer>
      <EmptyNotice
        v-else
        :title="$t('notes.no_notes')"
      />
      <template #button>
        <AddButton
          v-if="!isDesktop"
          :aria-label="$t('notes.add')"
          @add="handleAddNote"
        />
      </template>
    </NuxtLayout>
  </div>
</template>
