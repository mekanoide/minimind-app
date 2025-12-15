<script lang="ts" setup>
import type { Context } from '../../types/content'
import { useContextsStore } from '../stores/contexts'

const props = defineProps<{
  context: Context
}>()

const emit = defineEmits<{
  (e: 'open', contextSlot: string): void
}>()

const { t } = useI18n()
const contextsStore = useContextsStore()

const { openConfirmation } = useConfirmation()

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

async function deleteContext() {
  const confirmation = await openConfirmation({
    title: 'Eliminar contexto',
    description: `¿Seguro que deseas eliminar el contexto "${props.context.name}"?`,
    confirmMessage: t('delete'),
    cancelMessage: t('cancel')
  })

  if (confirmation) contextsStore.deleteContextById(props.context.id)
}
</script>

<template>
  <li class="flex items-center gap-2">
    <button
      class="p-2 rounded-3xl w-8 h-8"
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
      :maxlength="32"
    />
    <UButton
      variant="ghost"
      color="neutral"
      icon="i-tabler-trash"
      @click="deleteContext"
    />
  </li>
</template>
