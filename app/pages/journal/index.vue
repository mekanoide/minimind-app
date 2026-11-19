<script setup lang="ts">
import { watchDebounced } from '@vueuse/core'
import type { DateValue } from '@internationalized/date'
import type { JournalEntry } from '../../../types/content'
import { useEntriesStore } from '../../stores/entries'

definePageMeta({
  layout: false
})

const { isDesktop } = useDeviceType()

const { t, locale } = useI18n()
const entriesStore = useEntriesStore()
const searchStore = useSearchStore()

// --- Inline editing state ---
const editingEntryId = ref<string | null>(null)
const editingContent = ref('')
const originalEntryContent = ref('')
const isShowingComposer = ref<boolean>(false)

// --- Filters ---
const selectedDates = shallowRef<DateValue[] | undefined>([])
const isFilteringByDate = computed(() => (selectedDates.value?.length ?? 0) > 0)
const isSearching = computed(() => searchStore.searchTerm.length > 0)

/**
 * Returns a set of date keys (YYYY-MM-DD) that have at least one entry.
 * Used to disable days without entries in the calendar.
 */
const datesWithEntries = computed(() => {
  const dates = new Set<string>()
  for (const entry of entriesStore.sortedItems) {
    dates.add(toDateKey(new Date(entry.createdAt)))
  }
  return dates
})

/**
 * Checks whether a given CalendarDate has no entries (unavailable for selection).
 * @param date - The calendar date to check
 * @returns True if there are no entries on that date
 */
function hasDateEntries(date: {
  year: number
  month: number
  day: number
}): boolean {
  return datesWithEntries.value.has(dateValueToKey(date))
}

/**
 * Formatted label for the calendar filter button.
 */
/**
 * Converts a DateValue to a YYYY-MM-DD string key.
 * @param date - The date value to convert
 * @returns A date key string
 */
function dateValueToKey(date: {
  year: number
  month: number
  day: number
}): string {
  return `${date.year}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`
}

/**
 * Clears the calendar date filter.
 */
function clearDateFilter(): void {
  selectedDates.value = []
}

// --- Date grouping ---

type DateGroup = {
  label: string
  dateKey: string
  entries: JournalEntry[]
}

/**
 * Converts a Date to a YYYY-MM-DD string key.
 * @param date - The date to convert
 * @returns A date key string
 */
function toDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

/**
 * Formats a date as a short locale-formatted string.
 * @param date - The date to format
 * @returns A locale-formatted short date string
 */
function formatDateLabel(date: Date): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'short'
  }).format(date)
}

/**
 * Entries filtered by search query and/or calendar date.
 * Returns filtered items based on active filters.
 */
const filteredEntries = computed(() => {
  let items = entriesStore.sortedItems

  // Filter by calendar date
  if (isFilteringByDate.value) {
    const targetKeys = new Set((selectedDates.value ?? []).map(dateValueToKey))
    items = items.filter((entry) =>
      targetKeys.has(toDateKey(new Date(entry.createdAt)))
    )
  }

  // Filter by search term
  if (isSearching.value) {
    const q = searchStore.searchTerm.toLowerCase()
    items = items.filter((entry) => entry.content?.toLowerCase().includes(q))
  }

  return items
})

/**
 * Groups filtered entries by calendar day.
 */
const groupedEntries = computed<DateGroup[]>(() => {
  const groups = new Map<string, JournalEntry[]>()

  for (const entry of filteredEntries.value) {
    const date = new Date(entry.createdAt)
    const dateKey = toDateKey(date)

    if (!groups.has(dateKey)) {
      groups.set(dateKey, [])
    }
    groups.get(dateKey)!.push(entry)
  }

  return Array.from(groups.entries()).map(([dateKey, entries]) => ({
    dateKey,
    label: formatDateLabel(new Date(entries[0]!.createdAt)),
    entries
  }))
})

// --- Inline editing ---

/**
 * Enters edit mode for a specific entry.
 * @param entry - The entry to edit
 */
function startEditing(entry: JournalEntry): void {
  editingEntryId.value = entry.id
  editingContent.value = entry.content
  originalEntryContent.value = entry.content
}

/**
 * Exits edit mode.
 */
function stopEditing(): void {
  editingEntryId.value = null
  editingContent.value = ''
}

watchDebounced(
  editingContent,
  async (newContent) => {
    if (editingEntryId.value && newContent !== undefined) {
      await entriesStore.updateEntry({
        id: editingEntryId.value,
        content: newContent
      })
    }
  },
  { debounce: 500 }
)

// Update search results count
watch(filteredEntries, (entries) => {
  if (isSearching.value) {
    searchStore.totalMatches = entries.length
  }
})

/**
 * Saves the current content immediately and exits edit mode.
 */
async function handleSubmitEditing(): Promise<void> {
  if (editingEntryId.value) {
    await entriesStore.updateEntry({
      id: editingEntryId.value,
      content: editingContent.value
    })
  }
  stopEditing()
}

/**
 * Reverts the entry to its original content and exits edit mode.
 */
async function handleCancelEditing(): Promise<void> {
  if (editingEntryId.value) {
    await entriesStore.updateEntry({
      id: editingEntryId.value,
      content: originalEntryContent.value
    })
  }
  stopEditing()
}

// --- Entry actions ---

function handleAddEntry(): void {
  isShowingComposer.value = true
}

function handleCloseComposer(): void {
  isShowingComposer.value = false
}

/**
 * Creates a new journal entry and scrolls to bottom.
 * @param content - The markdown content for the new entry
 */
async function handleSubmitEntry(content: string): Promise<void> {
  await entriesStore.addEntry(content)
  isShowingComposer.value = false
}

/**
 * Soft-deletes an entry with undo toast.
 * @param id - The entry ID to delete
 */
async function handleDeleteEntry(id: string): Promise<void> {
  if (editingEntryId.value === id) {
    stopEditing()
  }

  await entriesStore.removeEntry(id)

  const toast = useToast()
  const toastInstance = toast.add({
    title: t('journal.deleted'),
    icon: 'i-mingcute-delete-line',
    duration: 5000,
    actions: [
      {
        label: t('undo'),
        size: 'md',
        onClick: async () => {
          await entriesStore.restoreEntry(id)
          toast.remove(toastInstance.id)
        }
      }
    ]
  })
}
</script>

<template>
  <NuxtLayout name="default">
    <template #subheader>
      <DashboardHeader :title="$t('journal.title')">
        <template #left>
          <UPopover>
            <UButton
              :color="isFilteringByDate ? 'primary' : 'neutral'"
              variant="ghost"
              icon="i-mingcute-calendar-2-line"
              size="xl"
            />
            <template #content>
              <div class="p-2 space-y-2">
                <UCalendar
                  v-model="selectedDates"
                  multiple
                  :locale="locale"
                  size="lg"
                >
                  <template #day="{ day }">
                    <UChip :show="hasDateEntries(day)" size="xs">
                      {{ day.day }}
                    </UChip>
                  </template>
                </UCalendar>
                <UButton
                  v-if="isFilteringByDate"
                  :label="$t('clear_label_filter')"
                  variant="ghost"
                  color="neutral"
                  block
                  @click="clearDateFilter"
                />
              </div>
            </template>
          </UPopover>
        </template>
        <template #right>
          <UButton
            v-if="isDesktop"
            icon="i-mingcute-diary-line"
            size="xl"
            class="px-6"
            :label="$t('journal.add')"
            @click="handleAddEntry"
          />
        </template>
      </DashboardHeader>
    </template>

    <div class="mx-auto" style="width: min(100%, 88ch)">
      <!-- Empty state -->
      <EmptyNotice
        v-if="entriesStore.entries.length === 0"
        :title="$t('journal.no_entries')"
      />
      <!-- No results -->
      <EmptyNotice
        v-else-if="filteredEntries.length === 0"
        :title="$t('search_no_results')"
      />

      <!-- Grouped entries. Every group but the first starts off-screen, so only
           those skip layout and paint until they scroll close to the viewport. -->
      <div
        v-for="(group, index) in groupedEntries"
        v-else
        :key="group.dateKey"
        class="space-y-2 overflow-x-hidden"
        :class="{ 'defer-render': index > 0 }"
      >
        <USeparator :label="group.label" />
        <JournalEntry
          v-for="entry in group.entries"
          :key="entry.id"
          v-model:content="editingContent"
          :entry="entry"
          :is-editing="editingEntryId === entry.id"
          :data-journal-entry="entry.id"
          @click="startEditing(entry)"
          @submit="handleSubmitEditing"
          @cancel="handleCancelEditing"
          @delete="handleDeleteEntry(entry.id)"
        />
      </div>
    </div>
    <!-- New entry composer -->
    <ResponsiveDialog
      v-model="isShowingComposer"
      :dismissible="false"
      @close="handleCloseComposer"
    >
      <JournalComposer
        @submit="handleSubmitEntry"
        @close="handleCloseComposer"
      />
    </ResponsiveDialog>
    <template #button>
      <AddButton
        v-if="!isDesktop"
        icon="i-mingcute-diary-line"
        :label="$t('journal.add')"
        @add="handleAddEntry"
      />
    </template>
  </NuxtLayout>
</template>
