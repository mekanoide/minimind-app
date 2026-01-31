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
    size="lg"
    class="text-neutral-900 dark:text-neutral-200 hover:bg-primary hover:dark:bg-primary hover:text-neutral-900! hover:dark:text-neutral-900!"
    active-class="bg-primary dark:bg-primary text-neutral-900! dark:text-neutral-900!"
  />
</template>

<style scoped></style>
