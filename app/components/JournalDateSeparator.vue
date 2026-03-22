<script setup lang="ts">
defineProps<{
  label: string
}>()
</script>

<template>
  <div class="flex items-center gap-4 my-4" role="separator">
    <USeparator class="flex-1" />
    <span class="text-xs font-bold text-(--ui-text-dimmed) uppercase shrink-0">
      {{ label }}
    </span>
    <USeparator class="flex-1" />
  </div>
</template>
