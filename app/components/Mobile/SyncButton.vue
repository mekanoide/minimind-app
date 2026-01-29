<script lang="ts" setup>
const { online } = defineProps<{
  online: boolean
}>()

const icon = computed(() => {
  if (online === null) {
    console.log('no user')
    return 'i-tabler-cloud-off'
  }
  return 'i-tabler-cloud'
})
</script>

<template>
  <UButton
    variant="ghost"
    color="neutral"
    class="text-inverted"
    size="xl"
    :icon="icon"
    :aria-label="$t('sync')"
  />
</template>
