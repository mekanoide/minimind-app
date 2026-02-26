export const useSearchStore = defineStore('search', () => {
  const isOpen = ref(false)
  const searchTerm = ref('')
  const totalMatches = ref(0)
  const currentMatchIndex = ref(0)

  function open() {
    isOpen.value = true
  }

  function close() {
    isOpen.value = false
    searchTerm.value = ''
    totalMatches.value = 0
    currentMatchIndex.value = 0
  }

  function goToNext() {
    if (totalMatches.value === 0) return
    currentMatchIndex.value = (currentMatchIndex.value + 1) % totalMatches.value
  }

  function goToPrevious() {
    if (totalMatches.value === 0) return
    currentMatchIndex.value =
      (currentMatchIndex.value - 1 + totalMatches.value) % totalMatches.value
  }

  return {
    isOpen,
    searchTerm,
    totalMatches,
    currentMatchIndex,
    open,
    close,
    goToNext,
    goToPrevious,
  }
})
