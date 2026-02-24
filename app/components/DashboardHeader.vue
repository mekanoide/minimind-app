<script setup lang="ts">
const props = defineProps<{
  title: string
}>()
</script>

<template>
  <header class="flex items-center justify-between mb-6 relative">
    <div class="flex gap-4 items-center">
      <h1 class="text-2xl font-bold">{{ props.title }}</h1>
      <slot name="left" />
    </div>
    <slot name="right" />
  </header>
</template>
