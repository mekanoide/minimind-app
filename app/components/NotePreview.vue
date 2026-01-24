<script setup lang="ts">
import type { Note } from '../../types/content'

const props = defineProps<{
  note: Note
}>()

const { locale } = useI18n()

const preview = computed(() => useMarkdown(props.note.preview))
</script>

<template>
  <MasonryCard :to="`/notes/${props.note.id}`">
    <h3
      v-if="props.note.title"
      class="font-semibold">
      {{ props.note.title }}
    </h3>
    <div
      v-if="preview"
      v-html="preview"
      class="text-sm line-clamp-3 mt-2" />
    <footer class="mt-2">
      <span class="text-xs text-neutral-500">
        <NuxtTime
          :locale="locale"
          :datetime="props.note.updatedAt"
          date-style="long"
          time-style="short" />
      </span>
    </footer>
  </MasonryCard>
</template>
