import { beforeEach, describe, expect, it } from 'vite-plus/test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createPinia, setActivePinia } from 'pinia'
import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import { useSpaceSyncStatusStore } from '../../app/stores/spaceSyncStatus'
import SpaceSyncBadge from '../../app/components/SpaceSyncBadge.vue'

/**
 * The component reads `useI18n` (provided in production by @nuxtjs/i18n), which
 * `mountSuspended` does not install. Keep the key and its params, so the test
 * asserts which string the badge reaches for.
 */
mockNuxtImport('useI18n', () => () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key} ${JSON.stringify({ count: params.count })}` : key
}))

/** UIcon needs the icon collection; the name is what the badge chooses. */
const iconStub = {
  props: ['name', 'size'],
  template: '<i :data-icon="name" />'
}

async function render(spaceId = 'space-1') {
  setActivePinia(createPinia())
  const store = useSpaceSyncStatusStore()
  const wrapper = await mountSuspended(SpaceSyncBadge, {
    props: { spaceId },
    global: { stubs: { UIcon: iconStub } }
  })
  return { store, wrapper }
}

describe('SpaceSyncBadge', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('renders nothing while the Space is idle', async () => {
    const { wrapper } = await render()

    expect(wrapper.find('span[role="img"]').exists()).toBe(false)
  })

  it('spins while a pass runs', async () => {
    const { store, wrapper } = await render()
    store.setSyncing('space-1')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('i').attributes('data-icon')).toBe(
      'i-mingcute-refresh-4-line'
    )
    expect(wrapper.find('span[role="img"]').attributes('title')).toBe(
      'spaces.sync.syncing'
    )
  })

  it('shows an offline device without a connection', async () => {
    const { store, wrapper } = await render()
    store.setOffline(['space-1'])
    await wrapper.vm.$nextTick()

    expect(wrapper.find('i').attributes('data-icon')).toBe(
      'i-mingcute-device-line'
    )
    expect(wrapper.find('span[role="img"]').attributes('title')).toBe(
      'spaces.sync.offline'
    )
  })

  it('shows the failure of the last pass', async () => {
    const { store, wrapper } = await render()
    store.setError('space-1', 'sharing.errors.failed')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('i').attributes('data-icon')).toBe(
      'i-mingcute-alert-line'
    )
    expect(wrapper.find('span[role="img"]').attributes('title')).toBe(
      'spaces.sync.error'
    )
  })

  it('counts the documents this device cannot read', async () => {
    const { store, wrapper } = await render()
    store.setSynced('space-1', 2)
    await wrapper.vm.$nextTick()

    expect(wrapper.find('i').attributes('data-icon')).toBe(
      'i-mingcute-lock-line'
    )
    expect(wrapper.find('span[role="img"]').attributes('title')).toBe(
      'spaces.sync.unreadable {"count":2}'
    )
  })

  it('asks to reopen the Space when its key is missing', async () => {
    const { store, wrapper } = await render()
    store.markUnreadable('space-1')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('span[role="img"]').attributes('title')).toBe(
      'spaces.sync.key_missing'
    )
  })
})

describe('spaces.sync strings', () => {
  const keys = ['syncing', 'offline', 'error', 'unreadable', 'key_missing']

  it.each(['en-GB', 'es-ES'])('defines every badge string in %s', (locale) => {
    const source = readFileSync(
      resolve(process.cwd(), `i18n/locales/${locale}.yaml`),
      'utf8'
    )
    const block =
      source.split(/^  sync:$/m)[1]?.split(/^  [a-z_]+:$/m)[0] ?? ''

    for (const key of keys) {
      expect(block).toContain(`    ${key}:`)
    }
  })
})
