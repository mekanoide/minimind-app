<script setup lang="ts">
const props = defineProps<{
  label: string
}>()

const emit = defineEmits<(e: 'add') => void>()
</script>

<template>
  <UButton
    class="fixed bottom-20 right-4 p-6 z-20 rounded-full lg:rounded-3xl lg:static lg:py-2 lg:px-4"
    icon="i-tabler-plus"
    color="primary"
    size="xl"
    :aria-label="props.label"
    @click="emit('add')"
  >
    <span class="hidden lg:inline">{{ props.label }}</span>
  </UButton>
</template>
