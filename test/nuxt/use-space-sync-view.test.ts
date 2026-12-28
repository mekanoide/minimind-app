import { beforeEach, describe, expect, it } from 'vite-plus/test'
import { computed } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { useSpaceSyncStatusStore } from '../../app/stores/spaceSyncStatus'
import { useSpaceSyncView } from '../../app/composables/useSpaceSyncView'

/**
 * Keep the i18n key and its params, so the test asserts which string each
 * status reaches for without depending on the locale files.
 */
mockNuxtImport('useI18n', () => () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key} ${JSON.stringify({ count: params.count })}` : key
}))

function render(spaceId: string | null | undefined = 'space-1') {
  setActivePinia(createPinia())
  const store = useSpaceSyncStatusStore()
  const view = useSpaceSyncView(computed(() => spaceId))
  return { store, view }
}

describe('useSpaceSyncView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('renders nothing while the Space is idle', () => {
    const { view } = render()

    expect(view.value).toBeNull()
  })

  it('spins while a pass runs', () => {
    const { store, view } = render()
    store.setSyncing('space-1')

    expect(view.value).toMatchObject({
      icon: 'i-iconoven-spinner',
      class: 'animate-spin opacity-70',
      label: 'spaces.sync.syncing'
    })
  })

  it('shows an offline device without a connection', () => {
    const { store, view } = render()
    store.setOffline(['space-1'])

    expect(view.value).toMatchObject({
      icon: 'i-iconoven-desktop-and-laptop',
      label: 'spaces.sync.offline'
    })
  })

  it('shows the failure of the last pass', () => {
    const { store, view } = render()
    store.setError('space-1', 'sharing.errors.failed')

    expect(view.value).toMatchObject({
      icon: 'i-iconoven-alert-triangle',
      class: 'text-error',
      label: 'spaces.sync.error'
    })
  })

  it('shows the Subscription requirement instead of a sync failure', () => {
    const { store, view } = render()
    store.setNeedsSubscription(['space-1'])

    expect(view.value).toMatchObject({
      icon: 'i-iconoven-cloud-off',
      label: 'spaces.sync.subscription',
      detail: 'spaces.sync.subscription_detail'
    })
  })

  it('counts the documents this device cannot read', () => {
    const { store, view } = render()
    store.setSynced('space-1', 2)

    expect(view.value).toMatchObject({
      icon: 'i-iconoven-lock',
      class: 'text-warning',
      label: 'spaces.sync.unreadable {"count":2}'
    })
  })

  it('asks to reopen the Space when its key is missing', () => {
    const { store, view } = render()
    store.markUnreadable('space-1')

    expect(view.value?.label).toBe('spaces.sync.key_missing')
  })

  it('stays empty until there is an Active Space', () => {
    const { store, view } = render(null)
    store.setSyncing('space-1')

    expect(view.value).toBeNull()
  })
})
