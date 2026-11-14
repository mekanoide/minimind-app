<script lang="ts" setup>
import type { Label } from '../../types/content'

/**
 * The label strip of a Document.
 *
 * It is the single place inside the document where labels are added, removed
 * and created: the applied ones are visible as chips (so the document shows
 * its own classification instead of hiding it behind an icon), and the picker
 * behind the button is the same `LabelSelector` the other surfaces use.
 */
const { t } = useI18n()
const labelsStore = useLabelsStore()

const model = defineModel<string[]>({ required: true })

/** Applied ids resolved to their labels; unknown ids are dropped, never rendered odd. */
const assigned = computed<Label[]>(() =>
  model.value
    .map((id) => labelsStore.labels.find((label) => label.id === id))
    .filter((label): label is Label => label !== undefined)
)

function remove(id: string): void {
  model.value = model.value.filter((existing) => existing !== id)
}
</script>

<template>
  <div class="flex flex-wrap items-center gap-2 px-1">
    <span
      v-for="label in assigned"
      :key="label.id"
      class="inline-flex items-center gap-1 rounded-3xl border border-outline px-2 py-1 text-xs"
    >
      {{ label.name }}
      <button
        type="button"
        class="opacity-60 transition-opacity hover:opacity-100"
        :aria-label="t('remove_label')"
        :title="t('remove_label')"
        @click="remove(label.id)"
      >
        <UIcon name="i-mingcute-close-line" size="12" />
      </button>
    </span>

    <ResponsivePopover>
      <UButton
        variant="ghost"
        color="neutral"
        size="xs"
        icon="i-mingcute-tag-line"
        :label="t('manage_labels')"
        class="opacity-70 transition-opacity hover:opacity-100"
      />
      <template #content>
        <LabelSelector v-model="model" />
      </template>
    </ResponsivePopover>
  </div>
</template>
