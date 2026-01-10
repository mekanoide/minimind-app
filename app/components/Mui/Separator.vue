<script setup lang="ts">
defineProps<{
  vertical?: boolean
}>()
</script>

<template>
  <div
    role="separator"
    class="border-neutral-900/10 dark:border-neutral-200/10"
    :class="{ 'border-t': !vertical, 'border-l h-full': vertical }"
  />
</template>
