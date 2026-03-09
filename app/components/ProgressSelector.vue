<script lang="ts" setup>
import type { Progress } from '../../types/content'

const { t } = useI18n()

const model = defineModel<Progress | null>()

const items = [
  {
    icon: 'i-tabler-inbox',
    label: t('tasks.kanban.pending'),
    value: 'pending' as Progress,
    onClick: () => {
      model.value = 'pending'
    }
  },
  {
    icon: 'i-tabler-list-check',
    label: t('tasks.kanban.ready'),
    value: 'ready' as Progress,
    onClick: () => {
      model.value = 'ready'
    }
  },
  {
    icon: 'i-tabler-progress',
    label: t('tasks.kanban.doing'),
    value: 'doing' as Progress,
    onClick: () => {
      model.value = 'doing'
    }
  },
  {
    icon: 'i-tabler-circle-check',
    label: t('tasks.kanban.done'),
    value: 'done' as Progress,
    onClick: () => {
      model.value = 'done'
    }
  }
]

/** Returns the label for the current progress value. */
const buttonLabel = computed(() => {
  if (!model.value) return t('tasks.kanban.progress')
  return items.find((o) => o.value === model.value)?.label
})

/** Returns the icon for the current progress value. */
const buttonIcon = computed(() => {
  if (!model.value) return 'i-tabler-columns-3'
  return items.find((o) => o.value === model.value)?.icon
})
</script>

<template>
  <ResponsiveMenu :items="items">
    <UButton
      size="xl"
      color="neutral"
      variant="outline"
      :aria-label="$t('tasks.kanban.progress')"
      :icon="buttonIcon"
      :label="buttonLabel"
    />
  </ResponsiveMenu>
</template>
