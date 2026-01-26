<script setup lang="ts">
import { onLongPress } from '@vueuse/core'
import type { Note } from '../../types/content'

const { locale } = useI18n()

const { note, selected } = defineProps<{
  note: Note
  selected: boolean
}>()

const emit = defineEmits<{
  (e: 'long-press', event: PointerEvent): void
}>()

const cardRef = ref<HTMLElement | null>(null)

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
  <MasonryCard
    ref="cardRef"
    class="data-[selected='true']:ring-primary!"
    :data-selected="selected"
  >
    <h3
      v-if="note.title"
      class="font-semibold"
    >
      {{ note.title }}
    </h3>
    <div
      v-if="preview"
      v-html="preview"
      class="text-sm line-clamp-3 mt-2"
    />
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
</template>
