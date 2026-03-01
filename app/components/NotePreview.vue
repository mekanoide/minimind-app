<script setup lang="ts">
import { onLongPress } from '@vueuse/core'
import type { Note } from '../../types/content'

const { t, locale } = useI18n()

const { isDesktop } = useDeviceType()

const notesStore = useNotesStore()
const contextsStore = useContextsStore()

const { note, selected } = defineProps<{
  note: Note
  selected: boolean
}>()

const isShowingLabels = ref(false)
const localLabels = ref<string[]>([])

const contextMenuItems = [
  {
    label: t('manage_labels'),
    icon: 'i-tabler-tag',
    onClick: () => handleManageLabels()
  },
  {
    label: t('move_to_another_context'),
    icon: 'i-tabler-arrow-right-to-arc',
    onClick: () => handleMoveToAnotherContext()
  },
  {
    label: note.favourite
      ? t('remove_from_favourites')
      : t('add_to_favourites'),
    icon: note.favourite ? 'i-tabler-star-off' : 'i-tabler-star',
    onClick: () => handleToggleFavourite()
  },

  {
    label: t('notes.delete'),
    icon: 'i-tabler-trash',
    onClick: () => handleDelete()
  }
]

const emit = defineEmits<{
  (e: 'long-press', event: PointerEvent): void
  (e: 'click'): void
}>()

const cardRef = ref<HTMLElement | null>(null)

function handleManageLabels() {
  localLabels.value = [...(note.labels || [])]
  isShowingLabels.value = true
}

watch(isShowingLabels, (showing) => {
  if (!showing) {
    notesStore.updateNote({ id: note.id, labels: [...localLabels.value] })
  }
})

function handleToggleFavourite() {
  notesStore.toggleFavouriteNote(note.id)
}

async function handleDelete() {
  await notesStore.removeNote(note.id)

  const toast = useToast()
  const toastInstance = toast.add({
    title: t('notes.deleted'),
    icon: 'i-tabler-trash',
    duration: 5000,
    actions: [
      {
        label: t('undo'),
        onClick: async () => {
          if (!note) return
          await notesStore.restoreNote(note.id)
          toast.remove(toastInstance.id)
        }
      }
    ]
  })
}

function handleMoveToAnotherContext() {
  contextsStore.openContextSwitcherForMove('notes', [note.id])
}

function handleLongPress(event: PointerEvent) {
  event.preventDefault()
  emit('long-press', event)
}

onLongPress(cardRef, handleLongPress, {
  modifiers: {
    prevent: true,
    stop: true
  }
})

const preview = computed(() => useMarkdown(note.preview))
</script>

<template>
  <UContextMenu v-if="isDesktop" :items="contextMenuItems">
    <MasonryCard
      ref="cardRef"
      class="data-[selected='true']:ring-primary!"
      :data-selected="selected"
      @long-press="handleLongPress"
      @click="emit('click')"
    >
      <h3 v-if="note.title" class="font-bold">
        {{ note.title }}
      </h3>
      <div v-if="preview" class="text-sm line-clamp-3 mt-2" v-html="preview" />
      <LabelList v-if="note.labels?.length > 0" :labels="note.labels" class="mt-2" />
      <footer class="mt-2">
        <span class="text-xs text-neutral-500">
          <NuxtTime
            :locale="locale"
            :datetime="note.updatedAt"
            date-style="short"
            time-style="short"
          />
        </span>
      </footer>
    </MasonryCard>
  </UContextMenu>
  <MasonryCard
    v-else
    ref="cardRef"
    class="data-[selected='true']:ring-primary!"
    :data-selected="selected"
    @long-press="handleLongPress"
    @click="emit('click')"
  >
    <h3 v-if="note.title" class="font-bold">
      {{ note.title }}
    </h3>
    <div v-if="preview" class="text-sm line-clamp-3 mt-2" v-html="preview" />
    <LabelList v-if="note.labels?.length > 0" :labels="note.labels" class="mt-2" />
    <footer class="mt-2">
      <span class="text-xs text-neutral-500">
        <NuxtTime
          :locale="locale"
          :datetime="note.updatedAt"
          date-style="short"
          time-style="short"
        />
      </span>
    </footer>
  </MasonryCard>
  <ResponsiveDialog v-model="isShowingLabels">
    <LabelSelector v-model="localLabels" />
  </ResponsiveDialog>
</template>
