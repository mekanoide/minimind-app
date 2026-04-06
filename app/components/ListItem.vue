<script setup lang="ts">
import type { ListItem } from '../../types/content'

defineProps<{
  isEditing: boolean
  highlightTerm?: string
}>()

const emit = defineEmits<{
  edit: []
  finish: []
  delete: []
}>()

const model = defineModel<ListItem>({ required: true })

/**
 * Starts editing mode for this list item.
 */
function handleStartEditing(): void {
  emit('edit')
}

/**
 * Cancels the current edition and reverts to the original title.
 */
function handleFinishEdition(): void {
  emit('finish')
}

/**
 * Deletes the current list item.
 */
function handleDeleteItem(): void {
  emit('delete')
}
</script>

<template>
  <Transition name="fade" mode="out-in">
    <li v-if="!isEditing" class="flex items-start pt-2 gap-2 group">
      <UIcon name="i-mingcute-dots-line" size="24" class="text-dimmed" />
      <UCheckbox v-model="model.checked" size="xl" class="mr-2" />
      <button
        type="button"
        class="text-left flex-1 h-full pb-2 border-b border-neutral-900/10 dark:border-neutral-100/10 group-last:border-none"
        @click="handleStartEditing"
      >
        {{ model.title }}
      </button>
    </li>
    <li v-else class="flex gap-2 py-2">
      <UTextarea
        v-model="model.title"
        autofocus
        size="lg"
        class="flex-1"
        :rows="1"
        autoresize
        @keydown.enter="handleFinishEdition"
        @keydown.esc="handleFinishEdition"
        @blur="handleFinishEdition"
      />
      <UButton
        variant="ghost"
        color="neutral"
        :aria-label="$t('delete')"
        icon="i-mingcute-delete-line"
        @click.stop="handleDeleteItem"
      />
    </li>
  </Transition>
</template>
