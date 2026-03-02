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
      <div class="space-y-4">
        <div>
          <h3 class="font-bold text-neutral-500 mb-2">
            {{ t('filter_by_labels') }}
          </h3>
          <div v-if="labelsStore.labels.length > 0">
            <UButton
              v-for="label in labelsStore.labels"
              :key="label.id"
              class="w-full flex text-left justify-between items-center"
              :class="{
                'text-primary': model.includes(label.id)
              }"
              variant="ghost"
              color="neutral"
              :trailing-icon="model.includes(label.id) ? 'i-tabler-check' : ''"
              size="xl"
              :label="`#${label.name}`"
              @click="toggleLabel(label.id)"
            />
          </div>
          <EmptyNotice v-else :title="$t('no_labels')" />
        </div>
        <USeparator v-if="hasActiveFilters" />
        <UButton
          v-if="hasActiveFilters"
          class="w-full"
          variant="ghost"
          color="neutral"
          icon="i-tabler-x"
          size="xl"
          :label="t('clear_label_filter')"
          @click="clearFilter"
        />
      </div>
    </template>
  </ResponsivePopover>
</template>
