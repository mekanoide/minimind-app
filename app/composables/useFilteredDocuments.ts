import { computed, ref, toValue, watch } from 'vue'
import type { MaybeRefOrGetter } from 'vue'
import { watchDebounced } from '@vueuse/core'
import type { DocumentSummary } from '../../types/v6'
import { filterDocumentsByLabels } from '../utils/document-views'
import { splitSearchCandidates } from '../utils/document-search'

/**
 * The Documents a View shows after the shared label filter and the search term.
 *
 * The filter order is deliberate: View/Space and label candidates first, then
 * title/excerpt matches, and only the remaining ids have their bodies read.
 * The result is keyed by a generation so a slow query cannot overwrite a newer
 * one. The match count feeds the search overlay, wherever it is rendered.
 */
export function useFilteredDocuments(documents: MaybeRefOrGetter<DocumentSummary[]>) {
  const searchStore = useSearchStore()
  const labelsStore = useLabelsStore()
  const documentsStore = useDocumentsStore()

  const byLabels = computed(() =>
    filterDocumentsByLabels(toValue(documents), labelsStore.selectedLabelIds)
  )

  const query = computed(() => searchStore.searchTerm.trim().toLowerCase())

  const candidates = computed(() =>
    splitSearchCandidates(byLabels.value, query.value)
  )

  const bodyMatchIds = ref<Set<string>>(new Set())
  const searchGeneration = ref(0)

  watchDebounced(
    () => ({
      needle: query.value,
      candidateIds: candidates.value.bodyCandidateIds
    }),
    async ({ needle, candidateIds }) => {
      const generation = ++searchGeneration.value
      if (!needle || candidateIds.length === 0) {
        bodyMatchIds.value = new Set()
        return
      }
      const matches = await documentsStore.searchBodies(needle, candidateIds)
      if (generation === searchGeneration.value) {
        bodyMatchIds.value = matches
      }
    },
    { debounce: 200 }
  )

  const filteredDocuments = computed(() => {
    if (!query.value) return byLabels.value
    return byLabels.value.filter(
      (document) =>
        candidates.value.textMatchIds.has(document.id) ||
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
