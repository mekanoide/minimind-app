<script setup lang="ts">
const searchStore = useSearchStore()
const inputRef = useTemplateRef('searchInput')

onMounted(() => {
  nextTick(() => {
    inputRef.value?.focus()
  })
})

function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter') {
    e.preventDefault()
    if (e.shiftKey) {
      searchStore.goToPrevious()
    } else {
      searchStore.goToNext()
    }
  }
  if (e.key === 'Escape') {
    e.preventDefault()
    searchStore.close()
  }
}
</script>

<template>
  <section
    class="fixed left-0 right-0 top-2 z-50 bg-default/60 backdrop-blur-xl p-4 flex items-center gap-2 shadow-md"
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
      :placeholder="$t('document_search.placeholder')"
      @keydown="handleKeydown"
    />
    <div class="flex items-center">
      <span
        v-if="searchStore.searchTerm.length > 0"
        class="text-sm whitespace-nowrap mr-4"
      >
        {{
          searchStore.totalMatches > 0
            ? `${searchStore.currentMatchIndex + 1} / ${searchStore.totalMatches}`
            : '0 / 0'
        }}
      </span>
      <UButton
        icon="i-mingcute-up-line"
        variant="ghost"
        color="neutral"
        :disabled="searchStore.totalMatches === 0"
        :aria-label="$t('document_search.previous')"
        @click="searchStore.goToPrevious()"
      />
      <UButton
        icon="i-mingcute-down-line"
        variant="ghost"
        color="neutral"
        :disabled="searchStore.totalMatches === 0"
        :aria-label="$t('document_search.next')"
        @click="searchStore.goToNext()"
      />
      <UButton
        icon="i-mingcute-close-line"
        variant="ghost"
        color="neutral"
        :aria-label="$t('close')"
        @click="searchStore.close()"
      />
    </div>
  </section>
</template>
