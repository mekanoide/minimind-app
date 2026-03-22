<script setup lang="ts">
import { watchDebounced } from '@vueuse/core'
import type { JournalEntry } from '../../../types/content'
import { useEntriesStore } from '../../stores/entries'

definePageMeta({
  layout: false
})

const { t } = useI18n()
const entriesStore = useEntriesStore()
const scrollContainer = useTemplateRef('scrollContainer')

// --- Inline editing state ---
const editingEntryId = ref<string | null>(null)
const editingContent = ref('')

// --- Date grouping ---

type DateGroup = {
  label: string
  dateKey: string
  entries: JournalEntry[]
}

/**
 * Formats a date as a human-readable label.
 * Returns "Hoy"/"Today" for today, "Ayer"/"Yesterday" for yesterday,
 * and a locale-formatted date for older entries.
 * @param date - The date to format
 * @returns A human-readable date label
 */
function formatDateLabel(date: Date): string {
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const entryDay = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const diffDays = Math.floor(
    (today.getTime() - entryDay.getTime()) / (1000 * 60 * 60 * 24)
  )

  if (diffDays === 0) return t('today')
  if (diffDays === 1) return t('journal.yesterday')

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'long'
  }).format(date)
}

/**
 * Groups sorted entries by calendar day.
 */
const groupedEntries = computed<DateGroup[]>(() => {
  const groups = new Map<string, JournalEntry[]>()

  for (const entry of entriesStore.sortedItems) {
    const date = new Date(entry.createdAt)
    const dateKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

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

// --- Entry actions ---

/**
 * Creates a new journal entry and scrolls to bottom.
 * @param content - The markdown content for the new entry
 */
async function handleAddEntry(content: string): Promise<void> {
  await entriesStore.addEntry(content)
  nextTick(() => {
    scrollToBottom()
  })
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
    icon: 'i-tabler-trash',
    duration: 5000,
    actions: [
      {
        label: t('undo'),
        onClick: async () => {
          await entriesStore.restoreEntry(id)
          toast.remove(toastInstance.id)
        }
      }
    ]
  })
}

/**
 * Scrolls the entry list to the bottom.
 */
function scrollToBottom(): void {
  const el = scrollContainer.value
  if (el) {
    el.scrollTop = el.scrollHeight
  }
}

/**
 * Handles clicking outside an editing entry to stop editing.
 */
function handleContainerClick(e: MouseEvent): void {
  if (editingEntryId.value) {
    const target = e.target as HTMLElement
    if (!target.closest('[data-journal-entry]')) {
      stopEditing()
    }
  }
}

onMounted(() => {
  nextTick(() => {
    scrollToBottom()
  })
})
</script>

<template>
  <NuxtLayout name="default">
    <DashboardHeader :title="$t('journal.title')" />

    <div
      ref="scrollContainer"
      class="flex-1 overflow-y-auto"
      @click="handleContainerClick"
    >
      <!-- Empty state -->
      <EmptyNotice
        v-if="entriesStore.entries.length === 0"
        :title="$t('journal.no_entries')"
      />

      <!-- Grouped entries -->
      <div v-else class="space-y-2 pb-4">
        <template
          v-for="group in groupedEntries"
          :key="group.dateKey"
        >
          <JournalDateSeparator :label="group.label" />
          <JournalEntry
            v-for="entry in group.entries"
            :key="entry.id"
            :entry="entry"
            :is-editing="editingEntryId === entry.id"
            :data-journal-entry="entry.id"
            v-model:content="editingContent"
            @click="startEditing(entry)"
            @update:content="editingContent = $event"
            @delete="handleDeleteEntry(entry.id)"
          />
        </template>
      </div>
    </div>

    <JournalComposer @submit="handleAddEntry" />
  </NuxtLayout>
</template>
