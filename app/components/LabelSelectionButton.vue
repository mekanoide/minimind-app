<script lang="ts" setup>
const { t } = useI18n()

const labelsStore = useLabelsStore()

const model = defineModel<string[]>({ required: true })

onMounted(() => {
  labelsStore.loadLabels()
})
</script>

<template>
  <ResponsivePopover>
    <UButton
      :aria-label="t('filter_by_labels')"
      icon="i-mingcute-tag-line"
      variant="ghost"
      color="neutral"
      size="xl"
    />
    <template #content>
      <LabelSelector v-model="model" />
    </template>
  </ResponsivePopover>
</template>
