<script lang="ts" setup>
import type { Label } from '../../types/content'

/**
 * Quick label filters in the sidebar.
 *
 * A label is not a destination here: clicking one applies a filter to the view
 * being shown, through the same store state the page toolbar uses. The list is
 * collapsed, ordered by creation (a stable definition of "recent") and capped
 * in height, so it can never push the account row out of reach.
 */
const props = withDefaults(
  defineProps<{
    /** How many labels the collapsed list shows. */
    limit?: number
  }>(),
  { limit: 5 }
)

const { t } = useI18n()
const labelsStore = useLabelsStore()
const isExpanded = ref(false)

const sortedLabels = computed<Label[]>(() =>
  [...labelsStore.labels].sort((a, b) => b.createdAt - a.createdAt)
)

const isFiltering = computed(() => labelsStore.isFiltering)

const hiddenCount = computed(() =>
  Math.max(sortedLabels.value.length - props.limit, 0)
)

/** Collapsed: the most recent few. Expanded: all of them, inside a scroll box. */
const visibleLabels = computed<Label[]>(() => {
  if (isExpanded.value) return sortedLabels.value
  if (isFiltering.value) {
    // Keep every selected label in sight so the active filter is always visible.
    const selected = sortedLabels.value.filter((label) =>
      labelsStore.selectedLabelIds.includes(label.id)
    )
    const rest = sortedLabels.value.filter(
      (label) => !labelsStore.selectedLabelIds.includes(label.id)
    )
    return [...selected, ...rest].slice(
      0,
      Math.max(props.limit, selected.length)
    )
  }
  return sortedLabels.value.slice(0, props.limit)
})

function isSelected(id: string): boolean {
  return labelsStore.selectedLabelIds.includes(id)
}
</script>

<template>
  <section v-if="sortedLabels.length > 0" class="space-y-2">
    <div class="flex items-center justify-between gap-2">
      <button
        type="button"
        class="flex flex-1 items-center gap-2 rounded-3xl p-2 font-bold text-left transition-all duration-300 hover:bg-elevated/50"
        :aria-expanded="isExpanded"
        @click="isExpanded = !isExpanded"
      >
        <UIcon name="i-mingcute-tag-line" size="24" />
        <span>{{ t('labels') }}</span>
        <UIcon
          :name="
            isExpanded
              ? 'i-mingcute-up-line'
              : 'i-mingcute-down-line'
          "
          size="16"
          class="ml-auto opacity-60"
        />
      </button>
      <UButton
        v-if="isFiltering"
        variant="ghost"
        color="neutral"
        size="xs"
        icon="i-mingcute-close-line"
        :aria-label="t('clear_label_filter')"
        :title="t('clear_label_filter')"
        @click="labelsStore.clearLabelFilter()"
      />
    </div>

    <div
      class="flex flex-col gap-1"
      :class="{ 'max-h-64 overflow-y-auto pr-1': isExpanded }"
    >
      <button
        v-for="label in visibleLabels"
        :key="label.id"
        type="button"
        class="flex items-center gap-2 rounded-3xl px-3 py-1.5 text-sm text-left transition-all duration-200 hover:bg-elevated/50"
        :class="isSelected(label.id) ? 'bg-elevated font-bold text-primary' : ''"
        :aria-pressed="isSelected(label.id)"
        @click="labelsStore.toggleLabelFilter(label.id)"
      >
        <UIcon
          :name="
            isSelected(label.id)
              ? 'i-mingcute-check-line'
              : 'i-mingcute-tag-line'
          "
          size="16"
          class="shrink-0 opacity-60"
        />
        <span class="truncate">{{ label.name }}</span>
      </button>

      <button
        v-if="!isExpanded && hiddenCount > 0"
        type="button"
        class="rounded-3xl px-3 py-1.5 text-sm text-left opacity-60 hover:bg-elevated/50"
        @click="isExpanded = true"
      >
        {{ t('show_all_labels', { count: sortedLabels.length }) }}
      </button>
    </div>
  </section>
</template>
