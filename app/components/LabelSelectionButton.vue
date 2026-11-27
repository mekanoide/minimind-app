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
      :aria-label="t('manage_labels')"
      icon="i-tabler-tag"
      variant="ghost"
      color="neutral"
      size="lg"
    />
    <template #content>
      <LabelSelector v-model="model" />
    </template>
  </ResponsivePopover>
</template>
