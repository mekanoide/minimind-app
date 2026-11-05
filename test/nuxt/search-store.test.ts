import { describe, it, expect, beforeEach } from 'vite-plus/test'
import { setActivePinia, createPinia } from 'pinia'
import { useSearchStore } from '../../app/stores/search'

// A store is a singleton — if we don't reset it between tests, state from one
// test leaks into the next. Creating a fresh Pinia instance in beforeEach
// ensures each test starts from a clean slate.
beforeEach(() => {
  setActivePinia(createPinia())
})

describe('useSearchStore', () => {
  describe('open / close', () => {
    it('sets isOpen to true', () => {
      const store = useSearchStore()
      store.open()
      expect(store.isOpen).toBe(true)
    })

    it('sets isOpen to false and resets all state', () => {
      const store = useSearchStore()
      store.searchTerm = 'hello'
      store.totalMatches = 5
      store.currentMatchIndex = 2

      store.close()

      expect(store.isOpen).toBe(false)
      expect(store.searchTerm).toBe('')
      expect(store.totalMatches).toBe(0)
      expect(store.currentMatchIndex).toBe(0)
    })
  })

  describe('goToNext', () => {
    it('does nothing when there are no matches', () => {
      const store = useSearchStore()
      store.goToNext()
      expect(store.currentMatchIndex).toBe(0)
    })

    it('advances to the next match', () => {
      const store = useSearchStore()
      store.totalMatches = 3

      store.goToNext()

      expect(store.currentMatchIndex).toBe(1)
    })

    it('wraps around from the last match back to the first', () => {
      const store = useSearchStore()
      store.totalMatches = 3
      store.currentMatchIndex = 2 // last match

      store.goToNext()

      expect(store.currentMatchIndex).toBe(0)
    })
  })

  describe('goToPrevious', () => {
    it('does nothing when there are no matches', () => {
      const store = useSearchStore()
      store.goToPrevious()
      expect(store.currentMatchIndex).toBe(0)
    })

    it('goes back to the previous match', () => {
      const store = useSearchStore()
      store.totalMatches = 3
      store.currentMatchIndex = 2

      store.goToPrevious()

      expect(store.currentMatchIndex).toBe(1)
    })

    it('wraps around from the first match back to the last', () => {
      const store = useSearchStore()
      store.totalMatches = 3
      store.currentMatchIndex = 0 // first match

      store.goToPrevious()

      expect(store.currentMatchIndex).toBe(2)
    })
  })
})
