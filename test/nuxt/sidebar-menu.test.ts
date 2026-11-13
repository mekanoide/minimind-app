import { describe, expect, it, vi } from 'vite-plus/test'
import { ref } from 'vue'
import type { App } from 'vue'
import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import SidebarMenu from '../../app/components/SidebarMenu.vue'

/**
 * `mockNuxtImport` factories are hoisted, so the mutable state they read has to
 * be hoisted with them.
 */
const hoisted = vi.hoisted(() => ({
  state: { user: null as { email?: string } | null }
}))

mockNuxtImport('useSupabaseUser', () => () => ref(hoisted.state.user))
mockNuxtImport('useLogout', () => () => ({ requestSignOut: vi.fn() }))
mockNuxtImport('useDeviceType', () => () => ({ isDesktop: true }))

const i18nStub = {
  install(app: App) {
    app.config.globalProperties.$t = (key: string) => key
  }
}

function mount() {
  return mountSuspended(SidebarMenu, {
    shallow: true,
    global: { plugins: [i18nStub] }
  })
}

describe('SidebarMenu account footer', () => {
  it('shows the account email instead of the donate button when signed in', async () => {
    hoisted.state.user = { email: 'persona@ejemplo.com' }
    const wrapper = await mount()
    const html = wrapper.html()

    expect(html).toContain('persona@ejemplo.com')
    // The donate entry is gone from the sidebar, not merely hidden behind auth.
    expect(html).not.toContain('support.donate')
    expect(html).not.toContain('sponsor')
  })

  it('renders no email when signed out', async () => {
    hoisted.state.user = null
    const wrapper = await mount()

    // The account paragraph is absent; the footer's mailto link is not it.
    expect(wrapper.find('p').exists()).toBe(false)
    expect(wrapper.html()).toContain('sync.sync_data')
  })
})
