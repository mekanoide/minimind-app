<script lang="ts" setup>
const user = useSupabaseUser()

const icon = computed(() => {
  if (user.value) {
    return 'i-tabler-cloud'
  }
  return 'i-tabler-cloud-off'
})
</script>

<template>
  <UButton
    variant="ghost"
    color="neutral"
    size="xl"
    :icon="icon"
    :aria-label="$t('sync')"
  />
</template>

<style scoped></style>
