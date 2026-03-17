<script lang="ts" setup>
import type { Label } from '../../types/content'
import { useLabelsStore } from '../stores/labels'

const props = defineProps<{
  labels: string[]
}>()

const labelsStore = useLabelsStore()

const labels = computed(() => {
  return props.labels
    .map((id) => labelsStore.labels.find((label: Label) => label.id === id))
    .filter((label): label is Label => label !== undefined)
})
</script>

<template>
  <ul v-if="labels && labels.length > 0" class="flex gap-1">
    <li
      v-for="label in labels"
      :key="label.id"
      class="text-xs border border-neutral-900/20 dark:border-neutral-100/20 rounded-3xl px-2 py-1"
    >
      {{ label.name }}
    </li>
  </ul>
</template>
