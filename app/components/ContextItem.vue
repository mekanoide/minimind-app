<script lang="ts" setup>
import type { Context } from '../../types/content'

const contextsStore = useContextsStore()
const isEditingContext = ref<boolean>(false)

const { context, index } = defineProps<{
  context: Context
  index: number
}>()

const menuItems = [
  {
    label: 'Edit',
    icon: 'i-tabler-pencil',
    onClick: () => {
      isEditingContext.value = true
    }
  },
  {
    label: 'Delete',
    icon: 'i-tabler-trash',
    onClick: () => {
      contextsStore.deleteContextBySlot(context.slot)
    }
  }
]

function handleSelectContext(context: Context) {
  contextsStore.setCurrentContext(context)
}
function handleFinishEditingContext() {
  isEditingContext.value = false
}
</script>

<template>
  <section>
    <ContextEditionItem
      v-if="isEditingContext"
      :key="context.id"
      :context="context"
      @open="handleOpenColorPicker"
      @end="handleFinishEditingContext"
    />
    <div
      v-else
      class="flex gap-2"
    >
      <UButton
        variant="solid"
        size="xl"
        class="flex-1 flex text-inverted items-center justify-between gap-2"
        :style="{
          backgroundColor: `var(--color-context-${context.color})`
        }"
        @click="handleSelectContext(context)"
      >
        <span class="flex-1 truncate text-left">
          {{ context.position }} {{ context.name }}
        </span>
        <UIcon
          v-if="context.id === contextsStore.currentContext?.id"
          name="i-tabler-circle-check-filled"
          class="ml-auto"
          size="24"
        />
      </UButton>
      <AdaptativeMenu :items="menuItems">
        <UButton
          variant="ghost"
          color="neutral"
          size="xl"
          icon="i-tabler-dots-vertical"
        />
      </AdaptativeMenu>
    </div>
  </section>
</template>
