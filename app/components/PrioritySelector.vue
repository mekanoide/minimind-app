<script lang="ts" setup>
const { t } = useI18n()

const items = [
  {
    label: t('priority.high'),
    value: 'high'
  },
  {
    label: t('priority.medium'),
    value: 'medium'
  },
  {
    label: t('priority.low'),
    value: 'low'
  }
]
</script>

<template>
  <ResponsiveMenu :items="items">
    <UButton
      size="xl"
      color="neutral"
      variant="outline"
      :label="$t('priority.label')"
    />
  </ResponsiveMenu>
</template>

<style scoped></style>
