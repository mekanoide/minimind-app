<script setup lang="ts">
const { items } = defineProps<{ items: string[] }>()

const emit = defineEmits<{
  (e: 'close' | 'fav' | 'download' | 'delete' | 'move' | 'labels'): void
}>()

const itemsCount = computed(() => {
  return items.length
})
</script>

<template>
  <div
    class="absolute bg-elevated/60 backdrop-blur-xl -inset-2 rounded-3xl flex gap-2 justify-between items-center p-2 shadow-lg z-20"
  >
    <div class="flex gap-1 items-center">
      <UTooltip :text="$t('exit_select_mode')">
        <UButton
          variant="ghost"
          color="neutral"
          icon="i-mingcute-arrow-left-line"
          size="xl"
          @click="emit('close')"
        />
      </UTooltip>
      <span> {{ itemsCount }} {{ $t('selected') }} </span>
    </div>
    <div class="flex gap-1 items-center">
      <UTooltip :text="$t('manage_labels')">
        <UButton
          variant="ghost"
          color="neutral"
          size="xl"
          icon="i-mingcute-tag"
          :aria-label="$t('manage_labels')"
          @click="emit('labels')"
        />
      </UTooltip>
      <UTooltip :text="$t('toggle_favourites')">
        <UButton
          variant="ghost"
          color="neutral"
          size="xl"
          icon="i-mingcute-star"
          :aria-label="$t('toggle_favourites')"
          @click="emit('fav')"
        />
      </UTooltip>
      <!--       <UButton
        variant="ghost"
        color="neutral"
        size="xl"
        icon="i-mingcute-download"
        :aria-label="$t('download_selected')"
        @click="emit('download')"
      /> -->
      <UTooltip :text="$t('move_to_another_context')">
        <UButton
          variant="ghost"
          color="neutral"
          size="xl"
          icon="i-mingcute-forward-2-line"
          :aria-label="$t('move_to_another_context')"
          @click="emit('move')"
        />
      </UTooltip>
      <UTooltip :text="$t('delete_selected')">
        <UButton
          variant="ghost"
          color="neutral"
          size="xl"
          icon="i-mingcute-delete-line"
          :aria-label="$t('delete_selected')"
          @click="emit('delete')"
        />
      </UTooltip>
    </div>
  </div>
</template>

<style scoped></style>
