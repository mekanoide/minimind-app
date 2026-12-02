<script setup lang="ts">
import { onKeyStroke, watchDebounced } from '@vueuse/core'
import type { DocumentSummary } from '../../types/v6'
import { sortDocuments } from '../utils/document-views'

definePageMeta({
  layout: false
})

const { t } = useI18n()
const spacesStore = useSpacesStore()
const searchStore = useSearchStore()
const documentsStore = useDocumentsStore()
const labelsStore = useLabelsStore()
const { documents } = storeToRefs(documentsStore)
const toast = useToast()
const composer = useTemplateRef<{ focus: () => void }>('composer')
useCaptureShortcut(composer)
const {
  handleSave: handleComposerSave,
  handleClose: handleComposerClose,
  handleExpand: handleExpandNote
} = useDocumentDraftComposer()

const { layout, sort, load: loadViewPreferences, setLayout, setSort } = useDocumentViewPreferences()

onMounted(loadViewPreferences)

/** Cards reads the same space feed with the user's persisted order. */
const sortedDocuments = computed(() => sortDocuments(documents.value, sort.value))

/** Document ids selected from the cards; empty means the normal view. */
const selection = ref<string[]>([])
const isSelecting = computed(() => selection.value.length > 0)

const isFilteringContent = computed(
  () => labelsStore.isFiltering || searchStore.searchTerm.trim().length > 0
)

/**
 * Documents whose Markdown matches the search term. Bodies are streamed only
 * while the search bar has text: the list itself never reads them.
 */
const bodyMatchIds = ref<Set<string>>(new Set())
const searchGeneration = ref(0)

watchDebounced(
  () => searchStore.searchTerm,
  async (term) => {
    const generation = ++searchGeneration.value
    const query = term.trim()
    if (!query) {
      bodyMatchIds.value = new Set()
      return
    }
    const matches = await documentsStore.searchBodies(query)
    if (generation === searchGeneration.value) {
      bodyMatchIds.value = matches
    }
  },
  { debounce: 200 }
)

const filteredDocuments = computed(() => {
  const byLabels = labelsStore.isFiltering
    ? sortedDocuments.value.filter((document) =>
        document.labels.some((id) => labelsStore.selectedLabelIds.includes(id))
      )
    : sortedDocuments.value

  const query = searchStore.searchTerm.trim().toLowerCase()
  if (!query) return byLabels
  return byLabels.filter(
    (document) =>
      document.title.toLowerCase().includes(query) ||
      (document.excerpt ?? '').toLowerCase().includes(query) ||
      bodyMatchIds.value.has(document.id)
  )
})

/** v5 parity: favourites get their own block above the rest. */
const filteredFavourites = computed(() =>
  filteredDocuments.value.filter((document) => document.favourite)
)
const filteredRegular = computed(() =>
  filteredDocuments.value.filter((document) => !document.favourite)
)

watch(
  () => filteredDocuments.value.length,
  (matches) => {
    searchStore.totalMatches = matches
  },
  { immediate: true }
)

watch(documents, (rows) => {
  if (!isSelecting.value) return
  const live = new Set(rows.map((row) => row.id))
  selection.value = selection.value.filter((id) => live.has(id))
})

onKeyStroke('Escape', () => {
  if (isSelecting.value) clearSelection()
})

function clearSelection(): void {
  selection.value = []
}

function startSelection(document: DocumentSummary): void {
  if (!selection.value.includes(document.id)) {
    selection.value = [...selection.value, document.id]
  }
}

function toggleSelection(document: DocumentSummary): void {
  selection.value = selection.value.includes(document.id)
    ? selection.value.filter((id) => id !== document.id)
    : [...selection.value, document.id]
}

async function openDocument(document: DocumentSummary): Promise<void> {
  // In selection mode a click toggles; opening is the normal-view action.
  if (isSelecting.value) {
    toggleSelection(document)
    return
  }
  await navigateTo(`/d/${document.id}`)
}

/* ---------------------------------------------------------------------------
 * Bulk actions
 * ------------------------------------------------------------------------- */

const isChoosingLabels = ref(false)
const labelsForSelection = ref<string[]>([])
/** Documents the label dialog applies to: the selection, or one card. */
const labelTargetIds = ref<string[]>([])

const selectedDocuments = computed(() =>
  documents.value.filter((document) => selection.value.includes(document.id))
)

async function handleBulkFavourite(): Promise<void> {
  if (selection.value.length === 0) return
  const allFavourite =
    selectedDocuments.value.length > 0 &&
    selectedDocuments.value.every((document) => document.favourite)
  await documentsStore.setFavouriteMany(selection.value, !allFavourite)
}

function handleBulkLabels(): void {
  labelTargetIds.value = [...selection.value]
  labelsForSelection.value = []
  isChoosingLabels.value = true
}

function handleBulkMove(): void {
  spacesStore.openSpaceSwitcherForMove([...selection.value])
  clearSelection()
}

async function applySelectionLabels(): Promise<void> {
  await documentsStore.addLabels(labelTargetIds.value, labelsForSelection.value)
  isChoosingLabels.value = false
  labelsForSelection.value = []
}

async function deleteDocuments(ids: string[]): Promise<void> {
  const removed = await documentsStore.removeDocuments(ids)
  if (removed.length === 0) return
  clearSelection()

  const toastInstance = toast.add({
    title: t('documents_deleted'),
    icon: 'i-tabler-trash',
    duration: 5000,
    actions: [
      {
        label: t('undo'),
        size: 'md',
        onClick: async () => {
          await documentsStore.restoreDocuments(removed)
          toast.remove(toastInstance.id)
        }
      }
    ]
  })
}

/** The card context menu acts on one Document, through the same paths. */
async function handleCardAction(
  document: DocumentSummary,
  action: 'favourite' | 'move' | 'delete'
): Promise<void> {
  switch (action) {
    case 'favourite':
      await documentsStore.toggleFavourite(document.id)
      return
    case 'move':
      spacesStore.openSpaceSwitcherForMove([document.id])
      return
    case 'delete':
      await deleteDocuments([document.id])
  }
}
</script>

<template>
  <NuxtLayout name="default">
    <template #subheader>
      <ViewHeader>
        <template #toolbar>
          <!-- <ViewLayoutToggle :model-value="layout" @update:model-value="setLayout" /> -->
          <ViewSortSelector :model-value="sort" @update:model-value="setSort" />
        </template>
        <DocumentComposer
          ref="composer"
          v-show="!searchStore.isOpen"
          :content-placeholder="$t('dashboard.add_placeholder')"
          :title-placeholder="$t('title_placeholder')"
          draft-key="dashboard"
          :disabled="spacesStore.isCurrentSpaceReadOnly"
          @save="handleComposerSave"
          @close="handleComposerClose"
          @expand="handleExpandNote"
        />
      </ViewHeader>
    </template>

    <DocumentSelectionBar
      v-if="isSelecting"
      :count="selection.length"
      @close="clearSelection"
      @labels="handleBulkLabels"
      @favourite="handleBulkFavourite"
      @move="handleBulkMove"
      @delete="deleteDocuments([...selection])"
    />

    <div v-if="filteredDocuments.length > 0" class="space-y-8">
      <section v-if="filteredFavourites.length > 0" class="space-y-3">
        <h2 class="font-bold text-dimmed">{{ $t('dashboard.favourites') }}</h2>
        <UiCardGrid :list="layout === 'list'">
          <DocumentCard
            v-for="document in filteredFavourites"
            :key="document.id"
            :document="document"
            :selected="selection.includes(document.id)"
            @open="openDocument"
            @select="startSelection"
            @action="handleCardAction"
          />
        </UiCardGrid>
      </section>

      <section v-if="filteredRegular.length > 0" class="space-y-3">
        <h2 v-if="filteredFavourites.length > 0" class="font-bold text-dimmed">
          {{ $t('dashboard.others') }}
        </h2>
        <UiCardGrid :list="layout === 'list'">
          <DocumentCard
            v-for="document in filteredRegular"
            :key="document.id"
            :document="document"
            :selected="selection.includes(document.id)"
            @open="openDocument"
            @select="startSelection"
            @action="handleCardAction"
          />
        </UiCardGrid>
      </section>
    </div>
    <UiEmptyState
      v-else
      :title="isFilteringContent ? $t('search_no_results') : $t('dashboard.empty')"
    />

    <UiDialog v-model="isChoosingLabels">
      <div class="space-y-4">
        <LabelSelector v-model="labelsForSelection" />
        <footer class="flex justify-end gap-2">
          <UButton
            variant="outline"
            color="neutral"
            :label="$t('cancel')"
            @click="isChoosingLabels = false"
          />
          <UButton
            :label="$t('save')"
            :disabled="labelsForSelection.length === 0"
            @click="applySelectionLabels"
          />
        </footer>
      </div>
    </UiDialog>
  </NuxtLayout>
</template>
