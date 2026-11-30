<script setup lang="ts">
definePageMeta({
  layout: false
})
</script>

<template>
  <NuxtLayout name="default">
    <template #subheader>
      <ViewHeader />
    </template>
    <UiEmptyState :title="$t('views.coming_soon')" />
  </NuxtLayout>
</template>
