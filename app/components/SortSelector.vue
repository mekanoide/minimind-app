<script lang="ts" setup>
import type { SortConfig, SortByOption } from '../../types/sorting'

const { t } = useI18n()

const model = defineModel<SortConfig>({ required: true })

interface DropdownItem {
  label: string
  value: string
  checked?: boolean
  type?: 'label' | 'separator'
}

const { options } = defineProps<{
  options: { label: string; value: string }[]
}>()

const orderList = [
  { label: t('sorting.order_asc'), value: 'asc' },
  { label: t('sorting.order_desc'), value: 'desc' }
]

const items = computed(() => [
  {
    label: t('sorting.sorted_by'),
    type: 'label' as const
  } as DropdownItem,
  ...options.map(
    (option) =>
      ({
        label: option.label,
        value: option.value,
        checked: model.value.by === option.value,
        onClick: () => handleUpdateSortBy(option.value)
      }) as DropdownItem
  ),
  { type: 'separator' as const } as DropdownItem,
  {
    label: t('sorting.order'),
    type: 'label' as const
  },
  ...orderList.map(
    (option) =>
      ({
        label: option.label,
        value: option.value,
        checked: model.value.order === option.value,
        onClick: handleToggleSortOrder
      }) as DropdownItem
  )
])

function handleUpdateSortBy(newValue: string): void {
  model.value = {
    ...model.value,
    by: newValue as SortByOption
  }
}

function handleToggleSortOrder() {
  model.value = {
    ...model.value,
    order: model.value.order === 'asc' ? 'desc' : 'asc'
  }
}
</script>

<template>
  <UDropdownMenu :items="items" size="lg">
    <UButton
      :aria-label="$t('sort_order')"
      icon="i-mingcute-filter-2-line"
      variant="ghost"
      color="neutral"
      size="lg"
    />
    <template #item="{ item }">
      <h3 v-if="item.type === 'label'" class="font-bold text-muted">
        {{ item.label }}
      </h3>
      <UButton
        v-else-if="item.type !== 'separator'"
        variant="ghost"
        class="w-full"
        :color="item.checked ? 'primary' : 'neutral'"
        size="lg"
        :trailing-icon="item.checked ? 'i-mingcute-check-line' : ''"
        :label="item.label"
      />
    </template>
  </UDropdownMenu>
</template>
