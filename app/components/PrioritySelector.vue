<script lang="ts" setup>
import type { Priority } from '../../types/content'

const { t } = useI18n()

const model = defineModel<Priority>()

const items = [
  {
    icon: 'i-tabler-flame',
    label: t('priority.high'),
    value: 'high',
    onClick: () => {
      model.value = 'high'
    }
  },
  {
    icon: 'i-tabler-dots',
    label: t('priority.medium'),
    value: 'medium',
    onClick: () => {
      model.value = 'medium'
    }
  },
  {
    icon: 'i-tabler-zzz',
    label: t('priority.low'),
    value: 'low',
    onClick: () => {
      model.value = 'low'
    }
  },
  {
    icon: 'i-tabler-ban',
    label: t('unset'),
    value: 'unset',
    onClick: () => {
      model.value = null
    }
  }
]

const buttonLabel = computed(() => {
  if (!model.value) return t('priority.label')
  return items.find((o) => o.value === model.value)?.label
})

const buttonIcon = computed(() => {
  if (!model.value) return
  return items.find((o) => o.value === model.value)?.icon
})

const buttonColor = computed(() => {
  if (model.value === 'high') return 'primary'
  return 'neutral'
})
</script>

<template>
  <ResponsiveMenu :items="items">
    <UButton
      size="xl"
      :color="buttonColor"
      variant="outline"
      :aria-label="$t('priority.label')"
      :icon="buttonIcon"
      :label="buttonLabel"
    />
  </ResponsiveMenu>
</template>
