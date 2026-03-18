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

const dummieLabels = [
  { id: '1', name: 'Label 1' },
  { id: '2', name: 'Label 2' },
  { id: '3', name: 'Labelsdkfghjasdkfgkdsfg' },
  { id: '4', name: 'Label 4' },
  { id: '5', name: 'asdfkgj asdfkgjdf fgkdgdsfk' },
  { id: '6', name: 'Label 6' },
  { id: '7', name: 'Label 7' },
  { id: '8', name: 'Label 8' },
  { id: '9', name: 'Label 9' },
  { id: '10', name: 'Label 10' },
  { id: '11', name: 'Label 11' },
  { id: '12', name: 'Label 12' },
  { id: '13', name: 'Label 13' },
  { id: '14', name: 'Label 14' },
  { id: '15', name: 'Label 15' },
  { id: '16', name: 'Label 16' },
  { id: '17', name: 'Label 17' },
  { id: '18', name: 'Label 18' },
  { id: '19', name: 'Label 19' },
  { id: '20', name: 'Label 20' },
  { id: '21', name: 'Label 21' },
  { id: '22', name: 'Label 22' },
  { id: '23', name: 'Label 23' },
  { id: '24', name: 'Label 24' },
  { id: '25', name: 'Label 25' },
  { id: '26', name: 'Label 26' },
  { id: '27', name: 'Label 27' },
  { id: '28', name: 'Label 28' },
  { id: '29', name: 'Label 29' },
  { id: '30', name: 'Label 30' },
  { id: '31', name: 'Label 31' },
  { id: '32', name: 'Label 32' },
  { id: '33', name: 'Label 33' },
  { id: '34', name: 'Label 34' },
  { id: '35', name: 'Label 35' },
  { id: '36', name: 'Label 36' },
  { id: '37', name: 'Label 37' },
  { id: '38', name: 'Label 38' },
  { id: '39', name: 'Label 39' },
  { id: '40', name: 'Label 40' },
  { id: '41', name: 'Label 41' },
  { id: '42', name: 'Label 42' },
  { id: '43', name: 'Label 43' },
  { id: '44', name: 'Label 44' },
  { id: '45', name: 'Label 45' },
  { id: '46', name: 'Label 46' },
  { id: '47', name: 'Label 47' },
  { id: '48', name: 'Label 48' },
  { id: '49', name: 'Label 49' },
  { id: '50', name: 'Label 50' }
]

function clearFilter() {
  model.value = []
}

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
              v-for="label in dummieLabels"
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
