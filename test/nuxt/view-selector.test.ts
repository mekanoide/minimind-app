import { describe, expect, it } from 'vite-plus/test'
import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import ViewSelector from '../../app/components/view/Selector.vue'

mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key }))

describe('ViewSelector', () => {
  it('renders the three Views as links', async () => {
    const wrapper = await mountSuspended(ViewSelector, { route: '/' })
    const links = wrapper.findAll('a')

    expect(links.map((link) => link.attributes('href'))).toEqual([
      '/documents',
      '/journal',
      '/tasks'
    ])

    wrapper.unmount()
  })

  it('marks Documents after the root redirect', async () => {
    const wrapper = await mountSuspended(ViewSelector, {
      route: '/',
      props: { variant: 'bar' }
    })
    const current = wrapper.findAll('[aria-current="page"]')

    expect(current).toHaveLength(1)
    expect(current[0]?.attributes('href')).toBe('/documents')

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
