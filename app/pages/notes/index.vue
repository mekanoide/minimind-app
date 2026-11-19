<script setup lang="ts">
import { breakpointsTailwind } from '@vueuse/core'
import type { SortByOption, SortConfig, SortOrder } from '../../../types/sorting'

const breakpoints = useBreakpoints(breakpointsTailwind)
const isDesktop = breakpoints.greaterOrEqual('lg')

definePageMeta({
  layout: false,
  alias: ['/', '/notes']
})

const { t } = useI18n()

const notesStore = useNotesStore()
const contextsStore = useContextsStore()
const searchStore = useSearchStore()
const importNote = useImportNote()
const selectedNotes = ref<string[]>([])
const isSelectionMode = ref<boolean>(false)
const labelsStore = useLabelsStore()
// The filter is shared with the sidebar, so both surfaces toggle the same state.
const selectedLabels = computed({
  get: () => labelsStore.selectedLabelIds,
  set: (ids: string[]) => labelsStore.setLabelFilter(ids)
})
const isFilteringByLabels = computed(() => labelsStore.isFiltering)

const isSearching = computed(() => searchStore.searchTerm.length > 0)

/**
 * Filters notes based on current search query or label filters
 * Returns an object with favourite and regular notes arrays
 */
const filteredNotes = computed(() => {
  // Search mode: filter all notes by search term
  if (isSearching.value) {
    const q = searchStore.searchTerm.toLowerCase()
    const results = notesStore.notes.filter(
      (note) => note.title?.toLowerCase().includes(q) || note.content?.toLowerCase().includes(q)
    )
    return { favourite: [], regular: results, total: results }
  }

  // Normal mode: filter by labels
  const filterByLabels = <T extends { labels?: string[] }>(items: T[]): T[] => {
    if (!isFilteringByLabels.value) return items
    return items.filter((item) => item.labels?.some((id) => selectedLabels.value.includes(id)))
  }

  const favourite = filterByLabels(notesStore.sortedFavouriteNotes)
  const regular = filterByLabels(notesStore.sortedRegularNotes)
  const total = [...favourite, ...regular]

  return { favourite, regular, total }
})

/**
 * Persists a composer draft and reports the failure itself: a read-only Space
 * returns null instead of throwing.
 */
async function createNoteFromDraft(payload: {
  title: string
  content: string
  labels: string[]
}) {
  const note = await notesStore.createNote({
    title: payload.title || t('notes.new'),
    content: payload.content,
    labels: payload.labels
  })
  if (!note) {
    useToast().add({
      title: t('sharing.error'),
      icon: 'i-mingcute-alert-line'
    })
  }
  return note
}

type ComposerPayload = {
  title: string
  content: string
  labels: string[]
}

const draftStore = useComposerDraftStore()

/**
 * The composer writes while the user types and emits again when it closes, so
 * both reach the same note. A promise chain keeps the order: a close has to see
 * the note its own debounced save created instead of racing it into an orphan.
 */
let composerQueue: Promise<void> = Promise.resolve()

function draftHasContent(payload: ComposerPayload): boolean {
  return payload.title.length > 0 || payload.content.trim().length > 0
}

/** Creates the note on the first write and updates it from then on. */
async function persistComposerDraft(payload: ComposerPayload): Promise<void> {
  if (!draftHasContent(payload)) return

  /* Same fallback as `createNoteFromDraft`: the composer keeps its title field
     empty for a quick capture, and an update that sent `''` would strip the
     placeholder title off a note the user never named. */
  const noteId = draftStore.noteId
  if (noteId) {
    await notesStore.updateNote({
      id: noteId,
      title: payload.title || t('notes.new'),
      content: payload.content,
      labels: payload.labels
    })
    return
  }

  const note = await createNoteFromDraft(payload)
  if (note) draftStore.setNoteId(note.id)
}

/** Closing an emptied draft drops the note it had already created. */
async function discardComposerNote(): Promise<void> {
  const noteId = draftStore.noteId
  if (noteId) await notesStore.removeNote(noteId)
  draftStore.setNoteId(null)
}

function handleComposerSave(payload: ComposerPayload): void {
  composerQueue = composerQueue.then(() => persistComposerDraft(payload))
}

function handleComposerClose(payload: ComposerPayload): void {
  composerQueue = composerQueue.then(async () => {
    if (!draftHasContent(payload)) {
      await discardComposerNote()
      return
    }

    await persistComposerDraft(payload)
    draftStore.setNoteId(null)
  })
}

/** Full-screen button: the note is saved and opened in its own page. */
function handleExpandNote(payload: ComposerPayload): void {
  composerQueue = composerQueue.then(async () => {
    await persistComposerDraft(payload)
    const noteId = draftStore.noteId
    draftStore.setNoteId(null)
    if (noteId) await navigateTo(`/notes/${noteId}`)
  })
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

  // The ids outlive the selection: the menu goes away, Undo still needs them.
  const ids = [...selectedNotes.value]
  await notesStore.removeNotesInBulk(ids)
  handleStopSelectionMode()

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
          await notesStore.restoreNotesInBulk(ids)
          toast.remove(toastInstance.id)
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

// The switcher runs the move after the confirmation, so the menu is dropped
// when the move happened, not when the dialog closes.
watch(
  () => contextsStore.lastMove,
  (move) => {
    if (move?.type !== 'notes') return
    if (move.ids.some((id) => selectedNotes.value.includes(id))) {
      handleStopSelectionMode()
    }
  }
)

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
        const mergedLabels = [...new Set([...note.labels, ...selectionLabels.value])]
        await notesStore.updateNote({ id, labels: mergedLabels })
      }
    }
  }
})

// Update search results count
watch(
  () => filteredNotes.value.total,
  (results) => {
    searchStore.totalMatches = results.length
  }
)

onMounted(() => {
  notesStore.loadSortPreferences()
})
</script>

<template>
  <NuxtLayout name="default">
    <template #subheader>
      <DashboardHeader :title="$t('notes.title')">
        <template #left>
          <LabelFilterButton v-if="!isSearching" v-model="selectedLabels" />
          <SortSelector v-if="!isSearching" v-model="sortConfig" :options="sortOptions" />
          <Transition appear name="slide-up">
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
            :aria-label="$t('notes.import')"
            size="xl"
            :variant="isDesktop ? 'outline' : 'ghost'"
            color="neutral"
            icon="i-mingcute-upload-line"
            @click="importNote.openFilePicker()"
          >
            <span class="hidden md:inline">{{ $t('notes.import') }}</span>
          </UButton>
        </template>
      </DashboardHeader>
      <!-- `v-show`: a draft survives the header being replaced by search. -->
      <DashboardComposer
        v-show="!searchStore.isOpen"
        class="mb-2"
        :content-placeholder="$t('notes.add_placeholder')"
        :title-placeholder="$t('title_placeholder')"
        draft-key="notes"
        :disabled="contextsStore.isCurrentContextReadOnly"
        @save="handleComposerSave"
        @close="handleComposerClose"
        @expand="handleExpandNote"
      />
    </template>
    <!-- Notes List -->
    <div class="space-y-4">
      <!-- Search mode: show all results together -->
      <template v-if="isSearching">
        <CardContainer v-if="filteredNotes.total.length > 0">
          <NotePreview
            v-for="note in filteredNotes.total"
            :key="note.id"
            :note="note"
            :selected="false"
            @click="navigateTo(`/notes/${note.id}`)"
          />
        </CardContainer>
        <EmptyNotice v-else :title="$t('search_no_results')" />
      </template>

      <!-- Normal mode: show favourite/regular separation -->
      <template v-else>
        <h2 v-if="filteredNotes.favourite.length > 0" class="font-bold text-neutral-500">
          {{ $t('notes.favourite_notes') }}
        </h2>
        <CardContainer v-if="filteredNotes.favourite.length > 0">
          <NotePreview
            v-for="note in filteredNotes.favourite"
            :key="note.id"
            :note="note"
            :selected="selectedNotes.includes(note.id)"
            @long-press="() => handleStartSelectionMode(note.id)"
            @click="handlePreviewClick(note.id)"
          />
        </CardContainer>
        <h2
          v-if="filteredNotes.favourite.length > 0 && filteredNotes.regular.length > 0"
          class="font-bold text-neutral-500"
        >
          {{ $t('notes.regular_notes') }}
        </h2>
        <CardContainer v-if="filteredNotes.regular.length > 0">
          <NotePreview
            v-for="note in filteredNotes.regular"
            :key="note.id"
            :note="note"
            :selected="selectedNotes.includes(note.id)"
            @long-press="() => handleStartSelectionMode(note.id)"
            @click="handlePreviewClick(note.id)"
          />
        </CardContainer>
        <EmptyNotice v-if="notesStore.notes.length === 0" :title="$t('notes.no_notes')" />
      </template>
    </div>
    <ResponsiveDialog v-model="isShowingSelectionLabels">
      <LabelSelector v-model="selectionLabels" />
    </ResponsiveDialog>
  </NuxtLayout>
</template>
