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
    @submit.prevent="handleSubmit"
  >
    <UInput
      v-model="state.title"
      type="text"
      :autofocus="true"
      class="flex-1"
      size="xl"
      :aria-label="$t('lists.new_list_item')"
      :placeholder="$t('lists.new_list_item_placeholder')"
    />
  </form>
</template>
