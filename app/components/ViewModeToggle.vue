<script lang="ts" setup>
const { t } = useI18n()
const contextsStore = useContextsStore()

const isKanban = computed(() => contextsStore.currentTasksProgressMode === 'kanban')

/** Toggles between list and kanban mode for the current context. */
async function toggleMode() {
  if (!contextsStore.currentContext) return
  const newMode = isKanban.value ? 'list' : 'kanban'
  await contextsStore.setTasksProgressMode(contextsStore.currentContext.id, newMode)
}
</script>

<template>
  <UButton
    :icon="isKanban ? 'i-tabler-list' : 'i-tabler-layout-kanban'"
    :aria-label="isKanban ? t('tasks.view_list') : t('tasks.view_kanban')"
    variant="ghost"
    color="neutral"
    size="xl"
    @click="toggleMode"
  />
</template>
