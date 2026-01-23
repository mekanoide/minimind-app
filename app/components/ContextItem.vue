<script lang="ts" setup>
import type { Context } from '../../types/content'

const contextsStore = useContextsStore()
const isEditingContext = ref<boolean>(false)

const { t } = useI18n()
const { context } = defineProps<{
  context: Context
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
      handleDeleteContext()
    }
  }
]

async function handleDeleteContext() {
  await contextsStore.removeContext(context.id)

  const toast = useToast()
  const toastInstance = toast.add({
    title: t('contexts.deleted'),
    icon: 'i-tabler-trash',
    duration: 5000,
    actions: [
      {
        label: t('undo'),
        onClick: async () => {
          await contextsStore.restoreContext(context.id)
          toast.remove(toastInstance.id)
        }
      }
    ]
  })
}

function handleSelectContext(context: Context) {
  contextsStore.setCurrentContext(context)
}
function handleFinishEditingContext() {
  isEditingContext.value = false
}

function handleSelectColor(color: string): void {
  if (!colorPickerSelected.value) return
  contextsStore.updateContext({ id: colorPickerSelected.value, color: color })
  colorPickerSelected.value = null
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
