<script setup lang="ts">
import type { ListItem } from '../../types/content'

const emit = defineEmits<{
  (e: 'edit'): void
}>()

const model = defineModel<ListItem>({ required: true })

/* 
const numericOrder = computed(() => {
  return model.value.position + 1
}) */
</script>

<template>
  <li class="flex items-center gap-2 group">
    <!--     <span class="text-neutral-400 dark:text-neutral-600 w-[3ch] text-right">
      {{ numericOrder }}
    </span>
    <UIcon
      name="i-tabler-grip-vertical"
      size="16"
      class="text-neutral-700"
    /> -->
    <UCheckbox
      v-model="model.checked"
      size="xl"
    />
    <button
      type="button"
      class="text-left py-2 flex-1 h-full border-b border-neutral-900/10 dark:border-neutral-200/10 group-last:border-none"
      @click="emit('edit')"
    >
      {{ model.title }}
    </button>
  </li>
</template>
