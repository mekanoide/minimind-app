<script setup lang="ts">
const { items } = defineProps<{ items: string[] }>()

const emit = defineEmits<{
  (e: 'close' | 'fav' | 'delete'): void
}>()

const itemsCount = computed(() => {
  return items.length
})
</script>

<template>
  <div
    class="absolute bg-elevated/60 backdrop-blur-xl -inset-2 rounded-3xl flex gap-2 justify-between items-center p-2 shadow-md z-20"
  >
    <div class="flex gap-1 items-center">
      <UButton
        variant="ghost"
        color="neutral"
        icon="i-tabler-arrow-left"
        size="xl"
        @click="emit('close')"
      />
      <span> {{ itemsCount }} {{ $t('selected') }} </span>
    </div>
    <div class="flex gap-1 items-center">
      <UButton
        variant="ghost"
        color="neutral"
        size="xl"
        icon="i-tabler-star"
        @click="emit('fav')"
      />
      <UButton
        variant="ghost"
        color="neutral"
        size="xl"
        icon="i-tabler-trash"
        @click="emit('delete')"
      />
    </div>
  </div>
</template>

<style scoped></style>
