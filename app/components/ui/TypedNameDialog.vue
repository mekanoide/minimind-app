<script setup lang="ts">
/**
 * Confirmation dialog gated by typing an exact name (Space deletion).
 * The caller supplies the copy; the dialog owns the input state, the match
 * check and the cancel/delete footer.
 */
const props = withDefaults(
  defineProps<{
    title: string
    label: string
    requiredName: string
    confirmLabel: string
    disabled?: boolean
    /** Space deletion confirms from Enter; sharing deletion uses the button only. */
    confirmOnEnter?: boolean
  }>(),
  { disabled: false, confirmOnEnter: false }
)

const emit = defineEmits<{
  (event: 'confirm'): void
}>()

const open = defineModel<boolean>()

const { t } = useI18n()

const typedName = ref('')
const canConfirm = computed(
  () => typedName.value.trim() === props.requiredName && !props.disabled
)

watch(open, (value) => {
  if (value) typedName.value = ''
})

function handleConfirm(): void {
  if (!canConfirm.value) return
  emit('confirm')
  open.value = false
}

function handleEnter(): void {
  if (props.confirmOnEnter) handleConfirm()
}
</script>

<template>
  <UiDialog v-model="open" :title="title">
    <section class="space-y-4">
      <slot />
      <UFormField name="space-name" :label="label">
        <UInput
          v-model="typedName"
          size="xl"
          class="w-full"
          autocomplete="off"
          :disabled="disabled"
          @keydown.enter.stop="handleEnter"
        />
      </UFormField>
      <footer class="flex flex-wrap gap-2">
        <UButton
          variant="outline"
          color="neutral"
          size="xl"
          icon="i-iconoven-close"
          :label="t('cancel')"
          @click="open = false"
        />
        <UButton
          color="error"
          size="xl"
          icon="i-iconoven-trash"
          :label="confirmLabel"
          :disabled="!canConfirm"
          @click="handleConfirm"
        />
      </footer>
    </section>
  </UiDialog>
</template>
