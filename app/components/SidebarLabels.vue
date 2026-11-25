<script lang="ts" setup>
import type { Label } from '../../types/v6'

/**
 * Quick label filters in the sidebar.
 *
 * A label is not a destination here: clicking one applies a filter to the
 * dashboard, and only one label filters at a time. The list is ordered by how
 * many Documents carry the label (most used first, alphabetical on ties) and
 * capped in height, so it can never push the account row out of reach.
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
const documentsStore = useDocumentsStore()
const isExpanded = ref(false)

/** How many Documents of the Active Space carry each label. */
const usage = computed<Record<string, number>>(() => {
  const counts: Record<string, number> = {}
  for (const document of documentsStore.documents) {
    for (const id of document.labels) {
      counts[id] = (counts[id] ?? 0) + 1
    }
  }
  return counts
})

/**
 * Most used first. The order never reacts to the selection, and the name
 * breaks ties so two labels with the same count keep a stable place.
 */
const sortedLabels = computed<Label[]>(() =>
  [...labelsStore.labels].sort((a, b) => {
    const used = (usage.value[b.id] ?? 0) - (usage.value[a.id] ?? 0)
    if (used !== 0) return used
    return a.name.localeCompare(b.name)
  })
)

const isFiltering = computed(() => labelsStore.isFiltering)

const hiddenCount = computed(() => Math.max(sortedLabels.value.length - props.limit, 0))

/**
 * Collapsed: the most used few. Filtering or expanded: every label, without
 * moving the selected one, so the active filter stays reachable.
 */
const visibleLabels = computed<Label[]>(() => {
  if (isExpanded.value || isFiltering.value) return sortedLabels.value
  return sortedLabels.value.slice(0, props.limit)
})

function isSelected(id: string): boolean {
  return labelsStore.selectedLabelIds[0] === id
}

/** One label at a time: clicking the active one clears the filter. */
function selectLabel(id: string): void {
  if (isSelected(id)) {
    labelsStore.clearLabelFilter()
    return
  }
  labelsStore.setLabelFilter([id])
}

function usageOf(id: string): number {
  return usage.value[id] ?? 0
}
</script>

<template>
  <section v-if="sortedLabels.length > 0" class="space-y-2">
    <div class="flex items-center justify-between gap-2">
      <button
        type="button"
        class="flex flex-1 items-center gap-2 rounded-xl p-2 font-bold text-left transition-all duration-300 hover:bg-elevated/40"
        :aria-expanded="isExpanded"
        @click="isExpanded = !isExpanded"
      >
        <UIcon name="i-mingcute-tag-line" size="24" />
        <span>{{ t('labels') }}</span>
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

    <div class="flex flex-col gap-1" :class="{ 'max-h-64 overflow-y-auto pr-1': isExpanded }">
      <button
        v-for="label in visibleLabels"
        :key="label.id"
        type="button"
        class="flex items-center gap-2 rounded-xl px-3 py-1.5 text-left transition-all duration-200 hover:bg-elevated/10"
        :class="isSelected(label.id) ? 'bg-elevated font-bold text-primary' : ''"
        :aria-pressed="isSelected(label.id)"
        @click="selectLabel(label.id)"
      >
        <span class="text-muted">#</span>
        <span class="truncate">{{ label.name }}</span>
        <span class="text-muted ms-auto">({{ usageOf(label.id) }})</span>
      </button>

      <button
        v-if="!isExpanded && !isFiltering && hiddenCount > 0"
        type="button"
        class="rounded-xl px-3 py-1.5 text-sm text-left opacity-60 hover:bg-elevated/40"
        @click="isExpanded = true"
      >
        {{ t('show_all_labels', { count: sortedLabels.length }) }}
      </button>
    </div>
  </section>
</template>
