<script lang="ts" setup>
const user = useSupabaseUser()
const { isSyncing } = useSync()

const icon = computed(() => {
  if (user.value === null) {
    console.log('no user')
    return 'i-tabler-cloud-off'
  }
  if (isSyncing.value) {
    return 'i-tabler-refresh'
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
