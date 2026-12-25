<script lang="ts" setup>
const { icon } = defineProps<{
  icon: string
  label: string
  active: boolean
}>()
</script>

<template>
  <UButton
    :icon="icon"
    :aria-label="label"
    :aria-pressed="active"
    :active="active"
    variant="ghost"
    color="neutral"
    size="xl"
    active-class="text-primary!"
  />
</template>
