<script lang="ts" setup>
import type { Label } from '../../types/content'
import { useLabelsStore } from '../stores/labels'

const props = defineProps<{
  labels: string[]
}>()

const labelsStore = useLabelsStore()

const labels = computed(() => {
  return props.labels.map((id) =>
    labelsStore.labels.find((label: Label) => label.id === id)
  )
})
</script>

<template>
  <ul
    v-if="labels && labels.length > 0"
    class="flex gap-1"
  >
    <li
      v-for="label in labels"
      :key="label?.id"
      class="text-sm border border-neutral-700 rounded-3xl px-2 py-1"
    >
      <span class="text-neutral-500">#</span>{{ label?.name }}
    </li>
  </ul>
</template>
