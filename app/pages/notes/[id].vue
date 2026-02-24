<script setup lang="ts">
import { watchDebounced } from '@vueuse/core'
import { useNotesStore } from '../../stores/notes'
import type { Note } from '../../../types/content'

definePageMeta({
  layout: 'headerless'
})

const route = useRoute()
const notesStore = useNotesStore()
const contextsStore = useContextsStore()

const { t } = useI18n()

const note = ref<Note | null>(null)
const isInitialLoad = ref<boolean>(true)
const isShowingMenu = ref<boolean>(false)
const isShowingLabels = ref<boolean>(false)

const menuItems = [
  {
    label: note.value ? t('remove_from_favourites') : t('add_to_favourites'),
    icon: 'i-tabler-star',
    onClick: handleToggleFavourite
  },
  {
    label: t('notes.save_md'),
    icon: 'i-tabler-download',
    onClick: handleExport
  },
  /*   {
    label: t('manage_labels'),
    icon: 'i-tabler-label',
    onClick: handleManageLabels
  }, */
  {
    label: t('move_to_another_context'),
    icon: 'i-tabler-arrow-left-from-arc',
    onClick: handleMoveToAnotherContext
  },
  {
    label: t('notes.delete'),
    icon: 'i-tabler-trash',
    onClick: handleDelete
  }
]

async function handleToggleFavourite() {
  if (!note.value) return
  notesStore.toggleFavouriteNote(note.value.id)
}

async function handleExport() {
  if (!note.value) return

  const blob = new Blob([note.value.content], { type: 'text/markdown' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${note.value.title || 'note'}.md`
  a.click()
  URL.revokeObjectURL(url)
}

function handleMoveToAnotherContext() {
  if (!note.value) return
  contextsStore.openContextSwitcherForMove('notes', [note.value.id])
}

/* function handleManageLabels() {
  // TODO: implement manage labels
  isShowingLabels.value = true
} */

async function handleUpdateNote() {
  if (!note.value || !note.value.id) return

  const rawNote = toRaw(note.value)

  const noteUpdates = {
    ...rawNote
  }
  await notesStore.updateNote(noteUpdates)
}

onMounted(async () => {
  const noteId = route.params.id as string
  note.value = await notesStore.getNoteById(noteId)
})

function handleBack() {
  navigateTo('/notes')
}

/**
 * Deletes a note and adds a toast notification that allows the user to undo the deletion.
 * @returns A promise that resolves when the note is deleted.
 */
async function handleDelete() {
  if (!note.value) return

  await notesStore.removeNote(note.value.id)
  navigateTo('/notes')

  const toast = useToast()
  const toastInstance = toast.add({
    title: t('notes.deleted'),
    icon: 'i-tabler-trash',
    duration: 5000,
    actions: [
      {
        label: t('undo'),
        onClick: async () => {
          if (!note.value) return
          await notesStore.restoreNote(note.value.id)
          toast.remove(toastInstance.id)
        }
      }
    ]
  })
}

// Observe changes in content and title
watchDebounced(
  note,
  () => {
    if (isInitialLoad.value) {
      isInitialLoad.value = false
      console.log('Initial load finished')
      return
    }
    handleUpdateNote()
  },
  {
    deep: true,
    debounce: 500
  }
)
</script>

<template>
  <article>
    <PageHeader>
      <UButton
        variant="ghost"
        icon="i-tabler-arrow-left"
        :ui="{ base: 'text-current hover:bg-white/20' }"
        :aria-label="$t('back')"
        @click="handleBack"
      />
      <EditableTextField
        v-if="note"
        v-model="note.title"
        class="flex-1"
        :placeholder="$t('title_placeholder')"
        tag="h1"
      />
      <ResponsiveMenu
        v-model="isShowingMenu"
        :items="menuItems"
      >
        <UButton
          variant="ghost"
          icon="i-tabler-dots-vertical"
          class="text-inherit"
          :aria-label="$t('open_menu')"
        />
      </ResponsiveMenu>
      <ResponsiveDialog v-model="isShowingLabels">
        <LabelSelector
          v-if="note"
          v-model="note.labels"
        />
      </ResponsiveDialog>
    </PageHeader>
    <!-- Content -->
    <div
      v-if="note"
      class="z-10 max-w-3xl mx-auto px-4"
      style="width: min(100%, 80ch)"
    >
      <MarkdownEditor
        v-if="note"
        v-model="note.content"
        autofocus
        class="mt-24 pb-24"
        :placeholder="$t('content_markdown_placeholder')"
      />
    </div>
  </article>
</template>
