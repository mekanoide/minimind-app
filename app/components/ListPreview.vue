<script setup lang="ts">
import { onLongPress } from '@vueuse/core'
import type { List } from '../../types/content'

const { locale } = useI18n()

const filteredContent = computed(() => {
  return list.items.slice(0, 3)
})

const { list, selected } = defineProps<{
  list: List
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
</script>

<template>
  <MasonryCard
    ref="cardRef"
    class="data-[selected='true']:ring-primary!"
    :data-selected="selected"
  >
    <!-- list card container -->
    <h3
      v-if="list.title"
      class="font-semibold"
    >
      {{ list.title }}
    </h3>
    <ul
      v-if="list.items"
      class="mt-2"
    >
      <li
        v-for="item in filteredContent"
        :key="item.position"
        class="border-b-1 border-neutral-900/10 dark:border-neutral-100/10 py-1 last:border-b-0 text-sm"
      >
        {{ item.title }}
      </li>
    </ul>
    <footer class="mt-2">
      <span class="text-xs text-neutral-500">
        <NuxtTime
          :locale="locale"
          :datetime="list.updatedAt"
          date-style="short"
          time-style="short"
        />
      </span>
    </footer>
  </MasonryCard>
</template>
