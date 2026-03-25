<script setup lang="ts">
import type { ListItem } from '../../types/content'

const { highlightTerm } = defineProps<{
  highlightTerm?: string
}>()

const emit = defineEmits<{
  (e: 'edit'): void
}>()

const model = defineModel<ListItem>({ required: true })

const highlightedSegments = computed(() => {
  const title = model.value.title ?? ''
  if (!highlightTerm) return [{ text: title, match: false }]

  const termLower = highlightTerm.toLowerCase()
  const titleLower = title.toLowerCase()
  const segments: Array<{ text: string; match: boolean }> = []
  let lastIndex = 0

  let pos = titleLower.indexOf(termLower)
  while (pos !== -1) {
    if (pos > lastIndex) {
      segments.push({ text: title.slice(lastIndex, pos), match: false })
    }
    segments.push({
      text: title.slice(pos, pos + highlightTerm.length),
      match: true
    })
    lastIndex = pos + highlightTerm.length
    pos = titleLower.indexOf(termLower, lastIndex)
  }

  if (lastIndex < title.length) {
    segments.push({ text: title.slice(lastIndex), match: false })
  }

  return segments
})
</script>

<template>
  <li class="flex items-center gap-2 group">
    <!--     <span class="text-neutral-400 dark:text-neutral-600 w-[3ch] text-right">
      {{ numericOrder }}
    </span>
    <UIcon
      name="i-mingcute-grip-vertical"
      size="16"
      class="text-neutral-700"
    /> -->
    <UCheckbox v-model="model.checked" size="xl" />
    <button
      type="button"
      class="text-left py-2 flex-1 h-full border-b border-neutral-900/10 dark:border-neutral-100/10 group-last:border-none"
      @click="emit('edit')"
    >
      <template v-if="highlightTerm">
        <span v-for="(segment, i) in highlightedSegments" :key="i"
          ><mark v-if="segment.match" class="search-highlight">{{
            segment.text
          }}</mark
          ><template v-else>{{ segment.text }}</template></span
        >
      </template>
      <template v-else>{{ model.title }}</template>
    </button>
  </li>
</template>
