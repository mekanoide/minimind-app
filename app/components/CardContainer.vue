<script setup lang="ts">
const props = defineProps<{
  list?: boolean
}>()
</script>

<template>
  <div
    class="grid grid-auto-col items-start gap-4"
    :style="
      props.list
        ? ''
        : 'grid-template-columns: repeat(auto-fill, minmax(min(100%, 16rem), 1fr))'
    "
  >
    <slot />
  </div>
</template>
