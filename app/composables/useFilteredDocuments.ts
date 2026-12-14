import { computed, ref, toValue, watch } from 'vue'
import type { MaybeRefOrGetter } from 'vue'
import { watchDebounced } from '@vueuse/core'
import type { DocumentSummary } from '../../types/v6'
import { filterDocumentsByLabels } from '../utils/document-views'

/**
 * The Documents a View shows after the shared label filter and the search term.
 *
 * Bodies are read only while the search bar has text, and the result is keyed
 * by a generation so a slow query cannot overwrite a newer one. The match count
 * feeds the search overlay, wherever the overlay is rendered.
 */
export function useFilteredDocuments(documents: MaybeRefOrGetter<DocumentSummary[]>) {
  const searchStore = useSearchStore()
  const labelsStore = useLabelsStore()
  const documentsStore = useDocumentsStore()

  const byLabels = computed(() =>
    filterDocumentsByLabels(toValue(documents), labelsStore.selectedLabelIds)
  )

  const bodyMatchIds = ref<Set<string>>(new Set())
  const searchGeneration = ref(0)

  watchDebounced(
    () => searchStore.searchTerm,
    async (term) => {
      const generation = ++searchGeneration.value
      const query = term.trim()
      if (!query) {
        bodyMatchIds.value = new Set()
        return
      }
      const matches = await documentsStore.searchBodies(query)
      if (generation === searchGeneration.value) {
        bodyMatchIds.value = matches
      }
    },
    { debounce: 200 }
  )

  const filteredDocuments = computed(() => {
    const query = searchStore.searchTerm.trim().toLowerCase()
    if (!query) return byLabels.value
    return byLabels.value.filter(
      (document) =>
        document.title.toLowerCase().includes(query) ||
        (document.excerpt ?? '').toLowerCase().includes(query) ||
        bodyMatchIds.value.has(document.id)
    )
  })

  const isFiltering = computed(
    () => labelsStore.isFiltering || searchStore.searchTerm.trim().length > 0
  )

  watch(
    () => filteredDocuments.value.length,
    (matches) => {
      searchStore.totalMatches = matches
    },
    { immediate: true }
  )

  return { filteredDocuments, isFiltering }
}
