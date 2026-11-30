<script lang="ts" setup>
import type { Label } from '../../../types/v6'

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

/** The "new label" row is mounted only while the user is adding one. */
const isAdding = ref(false)

const isManaging = ref(false)

function startAddLabel(): void {
  isAdding.value = true
}

function closeAddLabel(): void {
  isAdding.value = false
}
</script>

<template>
  <section class="space-y-2">
    <div class="flex items-center justify-between gap-2">
      <h3 class="flex-1 font-bold text-lg ml-2" :aria-expanded="isExpanded">
        {{ t('labels') }}
      </h3>
      <div class="flex items-center">
        <UButton
          variant="ghost"
          color="neutral"
          icon="i-tabler-adjustments-horizontal"
          :aria-label="t('manage_labels')"
          :title="t('manage_labels')"
          @click="isManaging = true"
        />
        <UButton
          variant="ghost"
          color="neutral"
          icon="i-tabler-plus"
          :aria-label="t('add_label')"
          :title="t('add_label')"
          @click="startAddLabel"
        />
      </div>
    </div>

    <div class="flex flex-col gap-1 overflow-y-auto">
      <LabelAddInput v-if="isAdding" @created="closeAddLabel" @cancel="closeAddLabel" />

      <button
        v-for="label in visibleLabels"
        :key="label.id"
        type="button"
        class="flex items-center gap-2 rounded-xl px-2 py-1.5 text-left transition-all duration-200 hover:bg-elevated"
        :class="isSelected(label.id) ? 'text-primary' : ''"
        :aria-pressed="isSelected(label.id)"
        @click="selectLabel(label.id)"
      >
        <span class="truncate">{{ label.name }}</span>
        <span class="text-muted">({{ usageOf(label.id) }})</span>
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

  <LabelManageDialog v-model="isManaging" />
</template>
