<script setup lang="ts">
defineProps<{
  list?: boolean
}>()
</script>

<template>
  <div
    class="grid grid-auto-col items-start gap-4"
    :style="
      list
        ? ''
        : 'grid-template-columns: repeat(auto-fill, minmax(clamp(8rem, 33%, 16rem), 1fr))'
    "
  >
    <slot />
  </div>
</template>
