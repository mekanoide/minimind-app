<script lang="ts" setup>
const { t } = useI18n()

const labelsStore = useLabelsStore()

const model = defineModel<string[]>({ required: true })
const searchQuery = ref('')

const hasActiveFilters = computed(() => model.value.length > 0)

/**
 * Filters labels by the current search query
 */
const filteredLabels = computed(() => {
  if (!searchQuery.value.trim()) return labelsStore.labels
  const q = searchQuery.value.trim().toLowerCase()
  return labelsStore.labels.filter((l) => l.name.toLowerCase().includes(q))
})

/**
 * Toggles a label's selection state in the filter
 * @param {string} labelId - The label ID to toggle
 */
function toggleLabel(labelId: string) {
  if (model.value.includes(labelId)) {
    model.value = model.value.filter((id) => id !== labelId)
  } else {
    model.value = [...model.value, labelId]
  }
}

/* function clearFilter() {
  model.value = []
} */

onMounted(() => {
  labelsStore.loadLabels()
})
</script>

<template>
  <ResponsivePopover>
    <UButton
      :aria-label="t('filter_by_labels')"
      icon="i-tabler-tag"
      variant="ghost"
      color="neutral"
      size="xl"
    />
    <template #content>
      <div class="min-w-56 grid gap-4">
        <UInput
          v-model="searchQuery"
          :placeholder="t('labels_placeholder')"
          icon="i-tabler-search"
          size="xl"
          class="w-full row-2 md:row-1"
          autofocus
          variant="subtle"
        />
        <div v-if="labelsStore.labels.length > 0" class="row-1 md:row-2">
          <div
            v-if="filteredLabels.length > 0"
            class="max-h-[50dvh] overflow-y-auto"
          >
            <UButton
              v-for="label in filteredLabels"
              :key="label.id"
              class="w-full flex text-left justify-between items-center truncate max-w-64"
              :class="{
                'text-primary': model.includes(label.id)
              }"
              variant="ghost"
              color="neutral"
              :trailing-icon="model.includes(label.id) ? 'i-tabler-check' : ''"
              size="xl"
              :label="label.name"
              :title="label.name"
              @click="toggleLabel(label.id)"
            />
          </div>
          <p v-else class="text-sm text-neutral-500 px-2 py-1">
            {{ t('search_no_results') }}
          </p>
        </div>
        <EmptyNotice v-else :title="$t('no_labels')" />
        <!--         <UButton
          v-if="hasActiveFilters"
          class="w-full"
          variant="ghost"
          color="neutral"
          icon="i-tabler-x"
          size="xl"
          :label="t('clear_label_filter')"
          @click="clearFilter"
        /> -->
      </div>
    </template>
  </ResponsivePopover>
</template>
