<script setup lang="ts">
const searchStore = useSearchStore()
</script>

<template>
  <section
    class="absolute left-0 right-0 top-0 z-50 bg-default/80 backdrop-blur-xl flex items-center gap-2 h-full"
  >
    <UInput
      ref="searchInput"
      v-model="searchStore.searchTerm"
      type="text"
      size="xl"
      icon="i-mingcute-search-line"
      autofocus
      class="flex-1"
      variant="none"
      :placeholder="$t('search_placeholder')"
    />
    <UButton
      icon="i-mingcute-close-line"
      variant="ghost"
      color="neutral"
      :aria-label="$t('close')"
      @click="searchStore.close()"
    />
  </section>
</template>
