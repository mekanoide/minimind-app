<script lang="ts" setup>
const { t } = useI18n()

const labelsStore = useLabelsStore()

const model = defineModel<string[]>({ required: true })

const hasActiveFilters = computed(() => model.value.length > 0)

function toggleLabel(labelId: string) {
  if (model.value.includes(labelId)) {
    model.value = model.value.filter((id) => id !== labelId)
  } else {
    model.value = [...model.value, labelId]
  }
}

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
      <LabelSelector v-model="model" />
    </template>
  </ResponsivePopover>
</template>
