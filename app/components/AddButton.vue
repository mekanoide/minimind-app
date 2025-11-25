<script setup lang="ts">
const props = defineProps<{
  label: string
}>()

const emit = defineEmits<(e: 'add') => void>()
</script>

<template>
  <UButton
    class="px-6 z-20 rounded-3xl shadow-lg"
    icon="i-tabler-plus"
    color="primary"
    size="xl"
    :aria-label="props.label"
    @click="emit('add')"
  >
    <span class="hidden lg:inline">{{ props.label }}</span>
  </UButton>
</template>
