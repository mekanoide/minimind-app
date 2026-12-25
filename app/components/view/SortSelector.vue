<script setup lang="ts">
import type { DropdownMenuItem } from '#ui/types'
import type { DocumentSort, DocumentSortField } from '../../../types/views'
import type { SortOrder } from '../../../types/sorting'

const model = defineModel<DocumentSort>({ required: true })

const { t } = useI18n()

const sortOptions: { label: string; value: DocumentSortField }[] = [
  { label: t('sorting.by_creation'), value: 'creation' },
  { label: t('sorting.by_title'), value: 'title' },
  { label: t('sorting.by_modification'), value: 'updated' }
]

const orderOptions: { label: string; value: SortOrder }[] = [
  { label: t('sorting.order_asc'), value: 'asc' },
  { label: t('sorting.order_desc'), value: 'desc' }
]

const items = computed<DropdownMenuItem[]>(() => [
  { label: t('sorting.sorted_by'), type: 'label' },
  ...sortOptions.map((option) => ({
    type: 'checkbox' as const,
    label: option.label,
    checked: model.value.by === option.value,
    class: model.value.by === option.value ? 'text-primary' : undefined,
    onSelect: () => {
      model.value = { ...model.value, by: option.value }
    }
  })),
  { type: 'separator' },
  { label: t('sorting.order'), type: 'label' },
  ...orderOptions.map((option) => ({
    type: 'checkbox' as const,
    label: option.label,
    checked: model.value.order === option.value,
    class: model.value.order === option.value ? 'text-primary' : undefined,
    onSelect: () => {
      model.value = { ...model.value, order: option.value }
    }
  }))
])
</script>

<template>
  <UDropdownMenu :items="items" :content="{ align: 'end' }" size="xl">
    <UButton
      icon="i-iconoven-sort"
      variant="ghost"
      color="neutral"
      size="lg"
      :aria-label="t('sort_order')"
    />
  </UDropdownMenu>
</template>
