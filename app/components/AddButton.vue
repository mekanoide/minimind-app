<script setup lang="ts">
const props = defineProps<{
  label: string
}>()

const emit = defineEmits<(e: 'add') => void>()
</script>

<template>
  <UButton
    class="p-6 z-20 rounded-full"
    icon="i-mingcute-add-line"
    color="primary"
    size="xl"
    :aria-label="props.label"
    @click="emit('add')"
  />
</template>
