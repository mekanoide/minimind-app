<script setup lang="ts">
import { useListsStore } from '../../stores/lists'
import type { SortConfig } from '../../../types/sorting'
import { useBreakpoints, breakpointsTailwind } from '@vueuse/core'

definePageMeta({
  layout: false
})

const breakpoints = useBreakpoints(breakpointsTailwind)
const isDesktop = breakpoints.greaterOrEqual('lg')

const listsStore = useListsStore()
const contextsStore = useContextsStore()
const searchStore = useSearchStore()

const { t } = useI18n()

const selectedLists = ref<string[]>([])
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
 * Filters lists based on current search query or label filters.
 * Returns an object with favourite and regular lists arrays.
 */
const filteredLists = computed(() => {
  // Search mode: filter all lists by search term
  if (isSearching.value) {
    const q = searchStore.searchTerm.toLowerCase()
    const results = listsStore.lists.filter(
      (list) =>
        list.title?.toLowerCase().includes(q) ||
        list.items.some((item) => item.title?.toLowerCase().includes(q))
    )
    return { favourite: [], regular: results, total: results }
  }

  // Normal mode: filter by labels
  const filterByLabels = <T extends { labels?: string[] }>(items: T[]): T[] => {
    if (!isFilteringByLabels.value) return items
    return items.filter((item) =>
      item.labels?.some((id) => selectedLabels.value.includes(id))
    )
  }

  const favourite = filterByLabels(listsStore.sortedFavouriteLists)
  const regular = filterByLabels(listsStore.sortedRegularLists)
  const total = [...favourite, ...regular]

  return { favourite, regular, total }
})

async function handleAddList() {
  const list = await listsStore.addNewList(t('lists.new_list'))
  navigateTo(`/lists/${list?.id}`)
}

function handleStartSelectionMode(listId: string) {
  isSelectionMode.value = true
  toggleSelectItem(listId)
}

function handleStopSelectionMode() {
  selectedLists.value = []
  isSelectionMode.value = false
}

function handlePreviewClick(listId: string) {
  if (!isSelectionMode.value) {
    navigateTo(`/lists/${listId}`)
  } else {
    toggleSelectItem(listId)
  }
}

function toggleSelectItem(listId: string) {
  if (selectedLists.value.includes(listId)) {
    selectedLists.value = selectedLists.value.filter((id) => id !== listId)
  } else {
    selectedLists.value.push(listId)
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
  get: () =>
    ({
      by: listsStore.sortBy,
      order: listsStore.sortOrder
    }) as SortConfig,
  set: (value: SortConfig) => {
    if (value.by !== listsStore.sortBy) {
      listsStore.setSortBy(value.by)
    }
    if (value.order !== listsStore.sortOrder) {
      listsStore.toggleSortOrder()
    }
  }
})

/**
 * Deletes the selected lists and adds a toast notification that allows the user to undo the deletion.
 * @returns A promise that resolves when the lists are deleted.
 */
function handleMoveSelection() {
  if (selectedLists.value.length === 0) return
  contextsStore.openContextSwitcherForMove('lists', selectedLists.value)
}

// The switcher runs the move after the confirmation, so the menu is dropped
// when the move happened, not when the dialog closes.
watch(
  () => contextsStore.lastMove,
  (move) => {
    if (move?.type !== 'lists') return
    if (move.ids.some((id) => selectedLists.value.includes(id))) {
      handleStopSelectionMode()
    }
  }
)

async function handleDeleteSelection() {
  if (selectedLists.value.length === 0) return

  // The ids outlive the selection: the menu goes away, Undo still needs them.
  const ids = [...selectedLists.value]
  await listsStore.removeListsInBulk(ids)
  handleStopSelectionMode()

  const toast = useToast()
  const toastInstance = toast.add({
    title: t('lists.deleted'),
    icon: 'i-mingcute-delete-line',
    duration: 5000,
    actions: [
      {
        label: t('undo'),
        size: 'md',
        onClick: async () => {
          await listsStore.restoreListsInBulk(ids)
          toast.remove(toastInstance.id)
        }
      }
    ]
  })
}

const isShowingSelectionLabels = ref(false)
const selectionLabels = ref<string[]>([])

function handleLabelsSelection() {
  if (selectedLists.value.length === 0) return
  selectionLabels.value = []
  isShowingSelectionLabels.value = true
}

watch(isShowingSelectionLabels, async (showing) => {
  if (!showing && selectionLabels.value.length > 0) {
    for (const id of selectedLists.value) {
      const list = listsStore.lists.find((l) => l.id === id)
      if (list) {
        const mergedLabels = [
          ...new Set([...list.labels, ...selectionLabels.value])
        ]
        await listsStore.updateList({ id, labels: mergedLabels })
      }
    }
  }
})

// Update search results count
watch(
  () => filteredLists.value.total,
  (results) => {
    searchStore.totalMatches = results.length
  }
)

onMounted(() => {
  listsStore.loadSortPreferences()
})
</script>

<template>
  <NuxtLayout name="default">
    <template #subheader>
      <DashboardHeader :title="$t('lists.title')">
        <template #left>
          <LabelFilterButton v-if="!isSearching" v-model="selectedLabels" />
          <SortSelector
            v-if="!isSearching"
            v-model="sortConfig"
            :options="sortOptions"
          />
          <Transition appear name="slide">
            <SelectionMenu
              v-if="isSelectionMode"
              :items="selectedLists"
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
            :label="$t('lists.add')"
            icon="i-mingcute-list-check-line"
            size="xl"
            class="px-6"
            @click="handleAddList"
          />
        </template>
      </DashboardHeader>
    </template>
    <!-- Lists -->
    <div class="space-y-4">
      <!-- Search mode: show all results together -->
      <template v-if="isSearching">
        <CardContainer v-if="filteredLists.total.length > 0">
          <ListPreview
            v-for="list in filteredLists.total"
            :key="list.id"
            :list="list"
            :selected="false"
            @click="navigateTo(`/lists/${list.id}`)"
          />
        </CardContainer>
        <EmptyNotice v-else :title="$t('search_no_results')" />
      </template>

      <!-- Normal mode: show favourite/regular separation -->
      <template v-else>
        <h2
          v-if="filteredLists.favourite.length > 0"
          class="font-bold text-neutral-500"
        >
          {{ $t('lists.favourite_lists') }}
        </h2>
        <CardContainer v-if="filteredLists.favourite.length > 0">
          <ListPreview
            v-for="list in filteredLists.favourite"
            :key="list.id"
            :list="list"
            :selected="selectedLists.includes(list.id)"
            @long-press="() => handleStartSelectionMode(list.id)"
            @click="handlePreviewClick(list.id)"
          />
        </CardContainer>
        <h2
          v-if="
            filteredLists.favourite.length > 0 &&
            filteredLists.regular.length > 0
          "
          class="font-bold text-neutral-500"
        >
          {{ $t('lists.regular_lists') }}
        </h2>
        <CardContainer v-if="filteredLists.regular.length > 0">
          <ListPreview
            v-for="list in filteredLists.regular"
            :key="list.id"
            :list="list"
            :selected="selectedLists.includes(list.id)"
            @long-press="() => handleStartSelectionMode(list.id)"
            @click="handlePreviewClick(list.id)"
          />
        </CardContainer>
        <EmptyNotice
          v-if="listsStore.lists.length === 0"
          :title="$t('lists.no_lists')"
        />
      </template>
    </div>

    <ResponsiveDialog v-model="isShowingSelectionLabels">
      <LabelSelector v-model="selectionLabels" />
    </ResponsiveDialog>
    <template #button>
      <AddButton
        v-if="!isDesktop"
        icon="i-mingcute-list-check-line"
        :label="$t('lists.add')"
        @add="handleAddList"
      />
    </template>
  </NuxtLayout>
</template>
