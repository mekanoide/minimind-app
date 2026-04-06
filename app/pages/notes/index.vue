<script setup lang="ts">
import { useNotesStore } from '../../stores/notes'
import { useBreakpoints, breakpointsTailwind } from '@vueuse/core'
import type {
  SortByOption,
  SortConfig,
  SortOrder
} from '../../../types/sorting'

const breakpoints = useBreakpoints(breakpointsTailwind)
const isDesktop = breakpoints.greaterOrEqual('lg')

definePageMeta({
  layout: false,
  alias: ['/', '/notes']
})

const { t } = useI18n()

const notesStore = useNotesStore()
const contextsStore = useContextsStore()
const selectedNotes = ref<string[]>([])
const isSelectionMode = ref<boolean>(false)
const selectedLabels = ref<string[]>([])
const isFilteringByLabels = computed(() => selectedLabels.value.length > 0)

const searchQuery = ref('')
const isSearching = computed(() => searchQuery.value.length > 0)
const searchResults = computed(() => {
  const q = searchQuery.value.toLowerCase()
  return notesStore.notes.filter(
    (note) =>
      note.title?.toLowerCase().includes(q) ||
      note.content?.toLowerCase().includes(q)
  )
})

function filterByLabels<T extends { labels?: string[] }>(items: T[]): T[] {
  if (!isFilteringByLabels.value) return items
  return items.filter((item) =>
    item.labels?.some((id) => selectedLabels.value.includes(id))
  )
}

const filteredFavouriteNotes = computed(() =>
  filterByLabels(notesStore.sortedFavouriteNotes)
)
const filteredRegularNotes = computed(() =>
  filterByLabels(notesStore.sortedRegularNotes)
)

async function handleAddNote() {
  const newTitle = t('notes.new')
  const note = await notesStore.addNewNote(newTitle)
  navigateTo(`/notes/${note?.id}`)
}

function handleStartSelectionMode(noteId: string) {
  isSelectionMode.value = true
  toggleSelectItem(noteId)
}

function handleStopSelectionMode() {
  selectedNotes.value = []
  isSelectionMode.value = false
}

function handlePreviewClick(noteId: string) {
  if (!isSelectionMode.value) {
    navigateTo(`/notes/${noteId}`)
  } else {
    toggleSelectItem(noteId)
  }
}

function toggleSelectItem(noteId: string) {
  if (selectedNotes.value.includes(noteId)) {
    selectedNotes.value = selectedNotes.value.filter((id) => id !== noteId)
  } else {
    selectedNotes.value.push(noteId)
  }
}

const sortOptions = [
  {
    label: t('sorting.by_title'),
    value: 'title'
  },
  {
    label: t('sorting.by_creation'),
    value: 'creation'
  },
  {
    label: t('sorting.by_modification'),
    value: 'modification'
  }
]

const sortConfig = computed({
  get: (): SortConfig => ({
    by: notesStore.sortBy as SortByOption,
    order: notesStore.sortOrder as SortOrder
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

async function handleDeleteSelection() {
  if (selectedNotes.value.length === 0) return

  await notesStore.removeNotesInBulk(selectedNotes.value)

  const toast = useToast()
  const toastInstance = toast.add({
    title: t('notes.deleted'),
    icon: 'i-mingcute-delete-line',
    duration: 5000,
    actions: [
      {
        label: t('undo'),
        size: 'md',
        onClick: async () => {
          await notesStore.restoreNotesInBulk(selectedNotes.value)
          toast.remove(toastInstance.id)
          selectedNotes.value = []
        }
      }
    ]
  })
}

async function handleFavSelection() {
  await notesStore.toggleFavouriteNotesInBulk(selectedNotes.value)
}

function handleMoveSelection() {
  if (selectedNotes.value.length === 0) return
  contextsStore.openContextSwitcherForMove('notes', selectedNotes.value)
}

const isShowingSelectionLabels = ref(false)
const selectionLabels = ref<string[]>([])

function handleLabelsSelection() {
  if (selectedNotes.value.length === 0) return
  selectionLabels.value = []
  isShowingSelectionLabels.value = true
}

watch(isShowingSelectionLabels, async (showing) => {
  if (!showing && selectionLabels.value.length > 0) {
    for (const id of selectedNotes.value) {
      const note = notesStore.notes.find((n) => n.id === id)
      if (note) {
        const mergedLabels = [
          ...new Set([...note.labels, ...selectionLabels.value])
        ]
        await notesStore.updateNote({ id, labels: mergedLabels })
      }
    }
  }
})

onMounted(() => {
  notesStore.loadSortPreferences()
})
</script>

<template>
  <NuxtLayout name="default">
    <DashboardHeader :title="$t('notes.title')">
      <template #left>
        <SearchBar v-model="searchQuery" />
        <LabelFilterButton v-if="!isSearching" v-model="selectedLabels" />
        <SortSelector
          v-if="!isSearching"
          v-model="sortConfig"
          :options="sortOptions"
        />
        <Transition appear name="slide">
          <SelectionMenu
            v-if="isSelectionMode"
            :items="selectedNotes"
            @fav="handleFavSelection"
            @labels="handleLabelsSelection"
            @move="handleMoveSelection"
            @close="handleStopSelectionMode"
            @delete="handleDeleteSelection"
          />
        </Transition>
      </template>
      <template #right>
        <UButton
          v-if="isDesktop"
          :label="$t('notes.add')"
          size="xl"
          icon="i-mingcute-sticker-line"
          class="px-6"
          @click="handleAddNote"
        />
      </template>
    </DashboardHeader>
    <!-- Search results -->
    <div v-if="isSearching" class="space-y-4">
      <CardContainer v-if="searchResults.length > 0">
        <NotePreview
          v-for="note in searchResults"
          :key="note.id"
          :note="note"
          :selected="false"
          @click="navigateTo(`/notes/${note.id}`)"
        />
      </CardContainer>
      <EmptyNotice v-else :title="$t('search_no_results')" />
    </div>
    <!-- Notes -->
    <div v-else class="space-y-4">
      <h2
        v-if="filteredFavouriteNotes.length > 0"
        class="font-bold text-neutral-500"
      >
        {{ $t('notes.favourite_notes') }}
      </h2>
      <CardContainer v-if="filteredFavouriteNotes.length > 0">
        <NotePreview
          v-for="note in filteredFavouriteNotes"
          :key="note.id"
          :note="note"
          :selected="selectedNotes.includes(note.id)"
          @long-press="() => handleStartSelectionMode(note.id)"
          @click="handlePreviewClick(note.id)"
        />
      </CardContainer>
      <h2
        v-if="
          filteredFavouriteNotes.length > 0 && filteredRegularNotes.length > 0
        "
        class="font-bold text-neutral-500"
      >
        {{ $t('notes.regular_notes') }}
      </h2>
      <CardContainer v-if="filteredRegularNotes.length > 0">
        <NotePreview
          v-for="note in filteredRegularNotes"
          :key="note.id"
          :note="note"
          :selected="selectedNotes.includes(note.id)"
          @long-press="() => handleStartSelectionMode(note.id)"
          @click="handlePreviewClick(note.id)"
        />
      </CardContainer>
      <EmptyNotice
        v-if="notesStore.notes.length === 0"
        :title="$t('notes.no_notes')"
      />
    </div>
    <ResponsiveDialog v-model="isShowingSelectionLabels">
      <LabelSelector v-model="selectionLabels" />
    </ResponsiveDialog>
    <template #button>
      <AddButton
        v-if="!isDesktop"
        icon="i-mingcute-sticker-line"
        :label="$t('notes.add')"
        @add="handleAddNote"
      />
    </template>
  </NuxtLayout>
</template>

<style scoped>
.slide-enter-active,
.slide-leave-active {
  transition: all 200ms ease-in;
}

.slide-enter-from,
.slide-leave-to {
  opacity: 0;
  translate: 0 -2rem;
}
</style>
