<script setup lang="ts">
import type { ListItem } from '../../types/content'

const emit = defineEmits<{
  (e: 'add', data: Partial<ListItem>): void
}>()

const state = reactive({
  title: '',
  description: ''
})

function clearState() {
  state.title = ''
  state.description = ''
}

function handleSubmit() {
  emit('add', state)
  clearState()
}
</script>

<template>
  <form
    class="flex gap-1"
    @submit.prevent="handleSubmit">
    <UTextarea
      v-model="state.title"
      variant="outline"
      autofocus
      autoresize
      :rows="1"
      :maxrows="3"
      class="flex-1"
      size="xl"
      :aria-label="$t('lists.new_list_item')"
      :placeholder="$t('lists.new_list_item_placeholder')"
      @keydown.enter.prevent="handleSubmit" />
  </form>
</template>
