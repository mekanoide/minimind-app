<script lang="ts" setup>
import type { Space } from '../../../types/v6'

/**
 * Inline form to create a Space.
 *
 * Mirrors LabelAddInput: the row owns the name, the colour, the confirm and the
 * cancel. Enter confirms, Escape discards, and an empty name is the same as
 * dismissing. The host decides whether the row is visible.
 */
withDefaults(
  defineProps<{
    /** Focus the field on mount; off when the row is not why the view opened. */
    autofocus?: boolean
  }>(),
  { autofocus: true }
)

const emit = defineEmits<{
  /** A Space exists now and is ready to be selected. */
  created: [space: Space]
  /** The row was dismissed without creating anything. */
  cancel: []
}>()

const { t } = useI18n()
const spacesStore = useSpacesStore()

const name = ref('')
const color = ref(spacesStore.getNextAvailableColor())

const canSubmit = computed(() => name.value.trim().length > 0)

function reset(): void {
  name.value = ''
  color.value = spacesStore.getNextAvailableColor()
}

function cancel(): void {
  reset()
  emit('cancel')
}

/**
 * Creates the Space and starts over. When the store cannot create it (limit,
 * storage error) the name and colour are dropped too, so the row never keeps a
 * value that looks pending after a dismissed attempt.
 */
async function submit(): Promise<void> {
  const trimmed = name.value.trim()
  if (!trimmed) {
    cancel()
    return
  }

  const space = await spacesStore.addNewSpace(trimmed, color.value)
  reset()
  if (space) emit('created', space)
}
</script>

<template>
  <div class="space-y-2">
    <UInput
      v-model="name"
      size="xl"
      class="w-full"
      :ui="{ base: 'pe-18', trailing: 'gap-1' }"
      :placeholder="t('contexts.new_context_placeholder')"
      :maxlength="32"
      :autofocus="autofocus"
      autocomplete="off"
      :aria-label="t('contexts.context_name')"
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
          :disabled="!canSubmit"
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
    <fieldset class="space-y-2">
      <legend class="text-sm font-bold text-muted">{{ t('contexts.pick_color') }}</legend>
      <SpaceColorPicker :selected="color" @select="color = $event" />
    </fieldset>
  </div>
</template>
