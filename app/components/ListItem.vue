<script setup lang="ts">
import type { ListItem } from '../../types/content'

const emit = defineEmits<{
  (e: 'delete'): void
}>()

const model = defineModel<ListItem>({ required: true })

const menuItems = [
  {
    label: 'Delete',
    icon: 'i-tabler-trash',
    onClick: () => {
      emit('delete')
    }
  }
]

const numericOrder = computed(() => {
  return model.value.position + 1
})
</script>

<template>
  <li
    class="py-4 flex items-center gap-2 border-b border-neutral-200 dark:border-neutral-800 last:border-0"
  >
    <UIcon
      name="i-tabler-grip-vertical"
      size="16"
      class="text-neutral-700"
    />
    <span class="text-neutral-400 dark:text-neutral-600 w-[3ch] text-right">
      {{ numericOrder }}
    </span>
    <UCheckbox
      v-model="model.checked"
      size="xl"
    />
    <EditableTextField
      v-model="model.title"
      class="flex-1"
      multiline
      :placeholder="$t('list_item_placeholder')"
    />
    <AdaptativeMenu :items="menuItems" />
  </li>
</template>
