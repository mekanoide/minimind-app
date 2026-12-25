<script lang="ts" setup>
import type { Label } from '../../../types/v6'

/**
 * Inline row to create a label.
 *
 * The row owns the name, the confirm and the cancel, so every place that
 * offers "add label" behaves the same: Enter confirms, Escape discards, and
 * an empty name is the same as dismissing. The host decides whether the row is
 * visible (the sidebar closes it once a label exists, a dialog can keep it
 * mounted to add several in a row).
 */
const props = withDefaults(
  defineProps<{
    /** A read-only Space copies the labels but cannot create new ones. */
    disabled?: boolean
    /** Focus the field on mount; off when the row is not why the view opened. */
    autofocus?: boolean
  }>(),
  { disabled: false, autofocus: true }
)

const emit = defineEmits<{
  /** A label exists now. A duplicate name resolves to the existing label. */
  created: [label: Label]
  /** The row was dismissed without creating anything. */
  cancel: []
}>()

const { t } = useI18n()
const labelsStore = useLabelsStore()

const name = ref('')

const canSubmit = computed(() => name.value.trim().length > 0)

function reset(): void {
  name.value = ''
}

function cancel(): void {
  reset()
  emit('cancel')
}

/**
 * Creates the label and starts over. When the store cannot create it (no
 * Space, read-only, storage error) the name is dropped too, so the row never
 * keeps a value that looks pending after a dismissed attempt.
 */
async function submit(): Promise<void> {
  if (props.disabled) return

  const trimmed = name.value.trim()
  if (!trimmed) {
    cancel()
    return
  }

  const label = await labelsStore.addNewLabel(trimmed)
  reset()
  if (label) emit('created', label)
}
</script>

<template>
  <UInput
    v-model="name"
    size="xl"
    class="w-full"
    :ui="{ base: 'pe-18', trailing: 'gap-1' }"
    :aria-label="t('label_name')"
    :placeholder="t('new_label_placeholder')"
    :maxlength="128"
    :disabled="disabled"
    :autofocus="autofocus"
    autocomplete="off"
    @keydown.enter.prevent="submit"
    @keydown.esc.prevent="cancel"
  >
    <template #trailing>
      <UButton
        variant="ghost"
        color="neutral"
        square
        icon="i-iconoven-check"
        :aria-label="t('confirm')"
        :title="t('confirm')"
        :disabled="disabled || !canSubmit"
        @click="submit"
      />
      <UButton
        variant="ghost"
        color="neutral"
        square
        icon="i-iconoven-close"
        :aria-label="t('cancel')"
        :title="t('cancel')"
        @click="cancel"
      />
    </template>
  </UInput>
</template>
