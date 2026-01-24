<script setup lang="ts">
import type { Note } from '../../types/content'

const { note } = defineProps<{
  note: Note
}>()

const { locale } = useI18n()

const preview = computed(() => useMarkdown(note.preview))
</script>

<template>
  <MasonryCard :to="`/notes/${note.id}`">
    <h3
      v-if="note.title"
      class="font-semibold">
      {{ note.title }}
    </h3>
    <div
      v-if="preview"
      v-html="preview"
      class="text-sm line-clamp-3 mt-2" />
    <footer class="mt-2">
      <span class="text-xs text-neutral-500">
        <NuxtTime
          :locale="locale"
          :datetime="note.updatedAt"
          date-style="short"
          time-style="short" />
      </span>
    </footer>
  </MasonryCard>
</template>
