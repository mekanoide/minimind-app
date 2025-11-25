<script setup lang="ts">
import type { Note } from '../../types/content'

const props = defineProps<{
  note: Note
}>()

const { locale } = useI18n()

const preview = computed(() => useMarkdown(props.note.preview))
</script>

<template>
  <MasonryCard>
    <NuxtLink
      :to="`/notes/${props.note.id}`"
      class="space-y-2"
    >
      <h3
        v-if="props.note.title"
        class="text-lg font-semibold"
      >
        {{ props.note.title }}
      </h3>
      <div
        v-html="preview"
        class="text-sm"
      />
      <footer>
        <span class="text-xs text-neutral-500">
          {{ $t('updated_at') }}
          <NuxtTime
            :locale="locale"
            :datetime="props.note.updatedAt"
            date-style="long"
            time-style="short"
          />
        </span>
      </footer>
    </NuxtLink>
  </MasonryCard>
</template>
