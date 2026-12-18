<script lang="ts" setup>
/**
 * Search field driven by `useSearchStore`.
 *
 * Rendered as an absolute layer over its positioned header (never `fixed`);
 * the header keeps its content and flow underneath. The document page enables
 * match navigation; list Views keep only the field and close button.
 */
const props = withDefaults(
  defineProps<{
    showNavigation?: boolean
  }>(),
  { showNavigation: false }
)

const { t } = useI18n()
const searchStore = useSearchStore()

const placeholder = computed(() =>
  props.showNavigation
    ? t('document_search.placeholder')
    : t('search_placeholder')
)

/** Enter jumps to the next match, Shift+Enter to the previous one. */
function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    searchStore.close()
    return
  }
  if (!props.showNavigation || e.key !== 'Enter') return
  e.preventDefault()
  if (e.shiftKey) {
    searchStore.goToPrevious()
  } else {
    searchStore.goToNext()
  }
}
</script>

<template>
  <section
    class="p-4 md:px-8 z-50 bg-default/80 backdrop-blur-xl flex items-center gap-2 absolute inset-0"
  >
    <UInput
      v-model="searchStore.searchTerm"
      type="text"
      size="xl"
      icon="i-iconoven-search"
      autofocus
      class="flex-1"
      :placeholder="placeholder"
      @keydown="handleKeydown"
    />
    <div v-if="showNavigation" class="flex items-center">
      <span v-if="searchStore.searchTerm.length > 0" class="text-sm whitespace-nowrap mr-4">
        {{
          searchStore.totalMatches > 0
            ? `${searchStore.currentMatchIndex + 1} / ${searchStore.totalMatches}`
            : '0 / 0'
        }}
      </span>
      <UButton
        icon="i-iconoven-chevron-up"
        variant="ghost"
        color="neutral"
        :disabled="searchStore.totalMatches === 0"
        :aria-label="t('document_search.previous')"
        @click="searchStore.goToPrevious()"
      />
      <UButton
        icon="i-iconoven-chevron-down"
        variant="ghost"
        color="neutral"
        :disabled="searchStore.totalMatches === 0"
        :aria-label="t('document_search.next')"
        @click="searchStore.goToNext()"
      />
    </div>
    <UButton
      icon="i-iconoven-close"
      variant="ghost"
      color="neutral"
      :aria-label="t('close')"
      @click="searchStore.close()"
    />
  </section>
</template>
