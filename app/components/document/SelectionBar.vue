<script setup lang="ts">
const { count } = defineProps<{ count: number }>()

const emit = defineEmits<{
  close: []
  labels: []
  favourite: []
  move: []
  delete: []
}>()

const { t } = useI18n()
</script>

<template>
  <div
    class="sticky top-2 z-20 mb-2 flex items-center justify-between gap-2 rounded-xl bg-elevated/80 p-2 shadow-lg backdrop-blur-xl"
  >
    <div class="flex items-center gap-1">
      <UButton
        variant="ghost"
        color="neutral"
        icon="i-iconoven-arrow-left"
        size="xl"
        :aria-label="t('exit_select_mode')"
        :title="t('exit_select_mode')"
        @click="emit('close')"
      />
      <span class="text-sm">{{ count }} {{ t('selected') }}</span>
    </div>
    <div class="flex items-center gap-1">
      <UButton
        variant="ghost"
        color="neutral"
        icon="i-iconoven-tag"
        size="xl"
        :aria-label="t('manage_labels')"
        :title="t('manage_labels')"
        @click="emit('labels')"
      />
      <UButton
        variant="ghost"
        color="neutral"
        icon="i-iconoven-star"
        size="xl"
        :aria-label="t('toggle_favourites')"
        :title="t('toggle_favourites')"
        @click="emit('favourite')"
      />
      <UButton
        variant="ghost"
        color="neutral"
        icon="i-iconoven-arrow-right"
        size="xl"
        :aria-label="t('move_to_another_context')"
        :title="t('move_to_another_context')"
        @click="emit('move')"
      />
      <UButton
        variant="ghost"
        color="error"
        icon="i-iconoven-trash"
        size="xl"
        :aria-label="t('delete_selected')"
        :title="t('delete_selected')"
        @click="emit('delete')"
      />
    </div>
  </div>
</template>
