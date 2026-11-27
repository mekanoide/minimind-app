<script setup lang="ts">
const props = defineProps<{
  message: string
}>()
</script>

<template>
  <div class="fixed bottom-4 left-1/2 transform -translate-x-1/2 z-50">
    <UAlert
      :title="message"
      color="error"
      icon="i-tabler-alert-triangle"
      class="shadow-lg"
    />
  </div>
</template>
