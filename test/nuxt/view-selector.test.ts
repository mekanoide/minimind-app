import { describe, expect, it } from 'vite-plus/test'
import { ref } from 'vue'
import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import ViewSelector from '../../app/components/view/Selector.vue'

mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key }))
mockNuxtImport('useNotificationFeed', () => () => ({ count: ref(0) }))

describe('ViewSelector', () => {
  it('renders Notifications and the three Views as links', async () => {
    const wrapper = await mountSuspended(ViewSelector, { route: '/notifications' })
    const links = wrapper.findAll('a')

    expect(links.map((link) => link.attributes('href'))).toEqual([
      '/notifications',
      '/documents',
      '/journal',
      '/tasks'
    ])

    wrapper.unmount()
  })

  it('marks Notifications as the current page', async () => {
    const wrapper = await mountSuspended(ViewSelector, {
      route: '/notifications',
      props: { variant: 'bar' }
    })
    const current = wrapper.findAll('[aria-current="page"]')

    expect(current).toHaveLength(1)
    expect(current[0]?.attributes('href')).toBe('/notifications')

    wrapper.unmount()
  })

  it('marks only the active View with aria-current', async () => {
    const wrapper = await mountSuspended(ViewSelector, {
      route: '/journal',
      props: { variant: 'bar' }
    })
    const current = wrapper.findAll('[aria-current="page"]')

    expect(current).toHaveLength(1)
    expect(current[0]?.attributes('href')).toBe('/journal')

    wrapper.unmount()
  })
})
