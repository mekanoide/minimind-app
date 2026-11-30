<script lang="ts" setup>
/**
 * Search field driven by `useSearchStore`.
 *
 * Two layouts share it: `header` replaces the page header in place (the
 * dashboard header is `relative`), `fixed` floats over the document page and
 * adds match navigation. Position and chrome are the only differences; the
 * field, the store and closing the search are the same.
 */
const props = withDefaults(
  defineProps<{
    variant?: 'header' | 'fixed'
  }>(),
  { variant: 'header' }
)

const { t } = useI18n()
const searchStore = useSearchStore()

const isFixed = computed(() => props.variant === 'fixed')

const placeholder = computed(() =>
  isFixed.value ? t('document_search.placeholder') : t('search_placeholder')
)

/** Enter jumps to the next match, Shift+Enter to the previous one. */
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
    class="z-50 bg-default/60 backdrop-blur-xl flex items-center gap-2"
    :class="
      isFixed
        ? 'fixed left-0 right-0 top-2 p-4 shadow-md'
        : 'absolute left-0 right-0 top-0 h-full'
    "
  >
    <UInput
      v-model="searchStore.searchTerm"
      type="text"
      size="xl"
      icon="i-tabler-search"
      autofocus
      class="flex-1"
      variant="none"
      :placeholder="placeholder"
      @keydown="isFixed ? handleKeydown : undefined"
    />
    <div v-if="isFixed" class="flex items-center">
      <span v-if="searchStore.searchTerm.length > 0" class="text-sm whitespace-nowrap mr-4">
        {{
          searchStore.totalMatches > 0
            ? `${searchStore.currentMatchIndex + 1} / ${searchStore.totalMatches}`
            : '0 / 0'
        }}
      </span>
      <UButton
        icon="i-tabler-chevron-up"
        variant="ghost"
        color="neutral"
        :disabled="searchStore.totalMatches === 0"
        :aria-label="t('document_search.previous')"
        @click="searchStore.goToPrevious()"
      />
      <UButton
        icon="i-tabler-chevron-down"
        variant="ghost"
        color="neutral"
        :disabled="searchStore.totalMatches === 0"
        :aria-label="t('document_search.next')"
        @click="searchStore.goToNext()"
      />
    </div>
    <UButton
      icon="i-tabler-x"
      variant="ghost"
      color="neutral"
      :aria-label="t('close')"
      @click="searchStore.close()"
    />
  </section>
</template>
