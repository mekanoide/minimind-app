<script setup lang="ts">
const { count } = defineProps<{
  count: number
}>()

const label = computed(() => (count > 99 ? '99+' : String(count)))
</script>

<template>
  <UBadge
    v-if="count > 0"
    :label="label"
    color="primary"
    variant="solid"
    size="sm"
    class="pointer-events-none absolute -top-1 -right-1 min-w-4 justify-center rounded-full px-1 py-0 leading-none tabular-nums"
    aria-hidden="true"
  />
</template>
