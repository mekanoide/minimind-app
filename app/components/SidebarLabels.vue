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

/** The inline "new label" row: open state and the name being typed. */
const isAdding = ref(false)
const newLabelName = ref('')

const isManaging = ref(false)

function startAddLabel(): void {
  newLabelName.value = ''
  isAdding.value = true
}

function cancelAddLabel(): void {
  isAdding.value = false
  newLabelName.value = ''
}

/**
 * Creates the label and closes the row. An empty name is the same as
 * discarding, and a duplicate name just resolves to the existing label.
 */
async function submitNewLabel(): Promise<void> {
  const name = newLabelName.value.trim()
  if (!name) {
    cancelAddLabel()
    return
  }
  await labelsStore.addNewLabel(name)
  cancelAddLabel()
}
</script>

<template>
  <section class="space-y-2">
    <div class="flex items-center justify-between gap-2">
      <h3
        class="flex-1 font-bold text-lg ml-2"
        :aria-expanded="isExpanded"
        @click="isExpanded = !isExpanded"
      >
        {{ t('labels') }}
      </h3>
      <div class="flex items-center">
        <UButton
          variant="ghost"
          color="neutral"
          icon="i-tabler-settings"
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

    <div class="flex flex-col gap-1" :class="{ 'max-h-64 overflow-y-auto pr-1': isExpanded }">
      <UInput
        v-if="isAdding"
        v-model="newLabelName"
        size="lg"
        class="w-full"
        :ui="{ base: 'pe-18', trailing: 'gap-1' }"
        :placeholder="t('new_label_placeholder')"
        :maxlength="128"
        autofocus
        autocomplete="off"
        @keydown.enter.prevent="submitNewLabel"
        @keydown.esc.prevent="cancelAddLabel"
      >
        <template #trailing>
          <UButton
            variant="ghost"
            color="neutral"
            size="sm"
            square
            icon="i-tabler-check"
            :aria-label="t('confirm')"
            :title="t('confirm')"
            :disabled="!newLabelName.trim()"
            @click="submitNewLabel"
          />
          <UButton
            variant="ghost"
            color="neutral"
            size="sm"
            square
            icon="i-tabler-x"
            :aria-label="t('cancel')"
            :title="t('cancel')"
            @click="cancelAddLabel"
          />
        </template>
      </UInput>

      <button
        v-for="label in visibleLabels"
        :key="label.id"
        type="button"
        class="flex items-center gap-2 rounded-xl px-2 py-1.5 text-left transition-all duration-200 hover:bg-elevated"
        :class="isSelected(label.id) ? 'text-primary' : ''"
        :aria-pressed="isSelected(label.id)"
        @click="selectLabel(label.id)"
      >
        <span class="text-muted">#</span>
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

  <ManageLabelsDialog v-model="isManaging" />
</template>
