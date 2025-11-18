<script lang="ts" setup>
import type { SortConfig, SortByOption } from '../../types/sorting'

const sortConfig = defineModel<SortConfig>({ required: true })

const props = defineProps<{
  options: { label: string; value: string }[]
}>()

function handleUpdateSortBy(newValue: string): void {
  sortConfig.value = {
    ...sortConfig.value,
    by: newValue as SortByOption
  }
}

function handleToggleSortOrder() {
  sortConfig.value = {
    ...sortConfig.value,
    order: sortConfig.value.order === 'asc' ? 'desc' : 'asc'
  }
}
</script>

<template>
  <div class="flex items-stretch gap-1">
    <USelect
      :model-value="sortConfig.by"
      variant="outline"
      color="neutral"
      class="w-40"
      :items="props.options"
      @update:model-value="handleUpdateSortBy"
    />
    <UButton
      :title="$t('sort_order')"
      variant="outline"
      color="neutral"
      size="lg"
      @click="handleToggleSortOrder"
    >
      <UIcon
        v-if="sortConfig.order === 'asc'"
        name="i-tabler-sort-ascending"
        size="24"
      />
      <UIcon
        v-else
        name="i-tabler-sort-descending"
        size="24"
      />
    </UButton>
  </div>
</template>
