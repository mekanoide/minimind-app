<script lang="ts" setup>
const { t } = useI18n()

const labelsStore = useLabelsStore()

const model = defineModel<string[]>({ required: true })

onMounted(() => {
  labelsStore.loadLabels()
})
</script>

<template>
  <UiPopover :label="t('manage_labels')">
    <UButton
      :aria-label="t('manage_labels')"
      icon="i-iconoven-tag"
      variant="ghost"
      color="neutral"
      size="xl"
    />
    <template #content>
      <LabelSelector v-model="model" />
    </template>
  </UiPopover>
</template>
