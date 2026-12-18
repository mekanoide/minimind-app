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
    label: option.label,
    checked: model.value.by === option.value,
    onSelect: () => {
      model.value = { ...model.value, by: option.value }
    }
  })),
  { type: 'separator' },
  { label: t('sorting.order'), type: 'label' },
  ...orderOptions.map((option) => ({
    label: option.label,
    checked: model.value.order === option.value,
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
    <template #item="{ item }">
      <h3 v-if="item.type === 'label'" class="font-bold text-muted">
        {{ item.label }}
      </h3>
      <button
        v-else-if="item.type !== 'separator'"
        class="w-full flex gap-2 items-center justify-between"
        :class="item.checked ? 'text-primary' : 'text-neutral'"
        size="lg"
      >
        {{ item.label }}
        <UIcon v-show="item.checked" name="i-iconoven-check-circle" size="24" />
      </button>
    </template>
  </UDropdownMenu>
</template>
