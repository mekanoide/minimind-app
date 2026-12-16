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
    :active="active"
    variant="ghost"
    size="xl"
    class="text-default hover:bg-primary-bg/10 hover:text-primary"
    active-class="bg-primary-bg/10 text-primary!"
  />
</template>
