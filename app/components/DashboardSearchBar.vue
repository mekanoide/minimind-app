<script setup lang="ts">
const searchStore = useSearchStore()
</script>

<template>
  <section
    class="absolute left-0 right-0 top-0 z-50 bg-default/60 backdrop-blur-xl flex items-center gap-2 h-full"
  >
    <UInput
      ref="searchInput"
      v-model="searchStore.searchTerm"
      type="text"
      size="xl"
      icon="i-tabler-search"
      autofocus
      class="flex-1"
      variant="none"
      :placeholder="$t('search_placeholder')"
    />
    <UButton
      icon="i-tabler-x"
      variant="ghost"
      color="neutral"
      :aria-label="$t('close')"
      @click="searchStore.close()"
    />
  </section>
</template>
