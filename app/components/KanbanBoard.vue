<script setup lang="ts">
import type { TabsItem } from '@nuxt/ui'
import type { Progress } from '../../types/content'

const { t } = useI18n()
const { isDesktop } = useDeviceType()

const columns: { key: Progress; label: string }[] = [
  { key: 'pending', label: t('tasks.kanban.pending') },
  { key: 'ready', label: t('tasks.kanban.ready') },
  { key: 'doing', label: t('tasks.kanban.doing') },
  { key: 'done', label: t('tasks.kanban.done') }
]

const tabItems = columns.map((col) => ({
  label: col.label,
  slot: col.key as string
})) satisfies TabsItem[]
</script>

<template>
  <!-- Desktop: 4 columns side by side -->
  <div v-if="isDesktop" class="grid grid-cols-4 gap-4">
    <KanbanColumn
      v-for="col in columns"
      :key="col.key"
      :title="col.label"
      :column-key="col.key"
    />
  </div>

  <!-- Mobile: tabs -->
  <UTabs
    v-else
    :items="tabItems"
    size="xl"
    :ui="{ trigger: 'grow' }"
    class="w-full"
  >
    <template
      v-for="col in columns"
      :key="col.key"
      #[col.key]
    >
      <KanbanColumn
        :title="col.label"
        :column-key="col.key"
      />
    </template>
  </UTabs>
</template>
