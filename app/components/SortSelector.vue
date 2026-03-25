<script lang="ts" setup>
import type { SortConfig, SortByOption } from '../../types/sorting'

const { t } = useI18n()

const model = defineModel<SortConfig>({ required: true })

const { options } = defineProps<{
  options: { label: string; value: string }[]
}>()

const orderList = [
  { label: t('sorting.order_asc'), value: 'asc' },
  { label: t('sorting.order_desc'), value: 'desc' }
]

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
  <ResponsivePopover>
    <UButton
      :aria-label="$t('sort_order')"
      icon="i-mingcute-filter-2-line"
      variant="ghost"
      color="neutral"
      size="xl"
    />
    <template #content>
      <div class="space-y-4">
        <div>
          <h3 class="font-bold text-neutral-500 mb-2">
            {{ $t('sorting.sorted_by') }}
          </h3>
          <UButton
            v-for="sortingItem in options"
            :key="sortingItem.value"
            class="w-full flex text-left justify-between items-center"
            :class="{
              'text-primary': model.by === sortingItem.value
            }"
            variant="ghost"
            color="neutral"
            :trailing-icon="
              model.by === sortingItem.value ? 'i-mingcute-check-line' : ''
            "
            size="xl"
            :label="sortingItem.label"
            @click="handleUpdateSortBy(sortingItem.value)"
          />
        </div>
        <USeparator />
        <div>
          <h3 class="font-bold text-neutral-500 mb-2">
            {{ $t('sorting.order') }}
          </h3>
          <UButton
            v-for="orderItem in orderList"
            :key="orderItem.value"
            class="w-full flex text-left justify-between items-center"
            :class="{
              'text-primary': model.order === orderItem.value
            }"
            variant="ghost"
            color="neutral"
            :label="orderItem.label"
            :trailing-icon="
              model.order === orderItem.value ? 'i-mingcute-check-line' : ''
            "
            size="xl"
            @click="handleToggleSortOrder"
          />
        </div>
      </div>
    </template>
  </ResponsivePopover>
</template>
