<script lang="ts" setup>
import type { Context } from '../../types/content'
import { useContextsStore } from '../stores/contexts'

const props = defineProps<{
  context: Context
}>()

const emit = defineEmits<{
  (e: 'open', contextSlot: string): void
  (e: 'end'): void
}>()

const contextsStore = useContextsStore()

const contextName = computed({
  get() {
    return props.context.name
  },
  set(value: string) {
    if (value === props.context.name) return
    contextsStore.updateContext({ id: props.context.id, name: value })
  }
})

function handleOpenColorPicker(contextSlot: string) {
  emit('open', contextSlot)
}

function handleStopEditing() {
  emit('end')
}
</script>

<template>
  <li class="flex items-center gap-2">
    <button
      class="p-2 rounded-3xl w-10 h-10"
      type="button"
      :style="{
        backgroundColor: `var(--color-context-${props.context.color})`
      }"
      @click="handleOpenColorPicker(props.context.id)"
    />
    <UInput
      v-model="contextName"
      class="flex-1"
      type="text"
      autofocus
      size="xl"
      :maxlength="32"
      @keydown.enter.stop="handleStopEditing"
      @keydown.esc.stop="handleStopEditing"
    />
    <UButton
      variant="ghost"
      color="neutral"
      icon="i-tabler-check"
      @click="handleStopEditing"
    />
  </li>
</template>
