<script lang="ts" setup>
import type { SortConfig } from '../../types/sorting'

const { sortBy, sortOrder } = defineProps<{
  sortBy: string
  sortOrder: string
}>()

const model = defineModel<SortConfig>()

const items = [
  {
    icon: 'i-tabler-sort-ascending',
    label: 'asc',
    value: 'asc'
  },
  {
    icon: 'i-tabler-sort-descending',
    label: 'desc',
    value: 'desc'
  }
]

const icon = computed(() => {
  return sortOrder === 'asc'
    ? 'i-tabler-sort-ascending'
    : 'i-tabler-sort-descending'
})
</script>

<template>
  <ResponsiveMenu :items="items">
    <UButton
      size="xl"
      color="neutral"
      variant="outline"
      :icon="icon"
    />
    <template #content> </template>
  </ResponsiveMenu>
</template>

<style scoped></style>
