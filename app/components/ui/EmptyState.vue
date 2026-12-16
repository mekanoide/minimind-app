<script setup lang="ts">
const props = defineProps<{
  title: string
}>()
</script>

<template>
  <p class="text-xl font-bold text-muted">{{ props.title }}</p>
</template>
