import { describe, expect, it } from 'vite-plus/test'
import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import ViewSelector from '../../app/components/view/Selector.vue'

mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key }))

describe('ViewSelector', () => {
  it('renders Home and the three Views as links', async () => {
    const wrapper = await mountSuspended(ViewSelector, { route: '/' })
    const links = wrapper.findAll('a')

    expect(links.map((link) => link.attributes('href'))).toEqual([
      '/',
      '/documents',
      '/feed',
      '/board'
    ])

    wrapper.unmount()
  })

  it('marks Home as current on the dashboard route', async () => {
    const wrapper = await mountSuspended(ViewSelector, {
      route: '/',
      props: { variant: 'bar' }
    })
    const current = wrapper.findAll('[aria-current="page"]')

    expect(current).toHaveLength(1)
    expect(current[0]?.attributes('href')).toBe('/')

    wrapper.unmount()
  })

  it('marks only the active View with aria-current', async () => {
    const wrapper = await mountSuspended(ViewSelector, {
      route: '/feed',
      props: { variant: 'bar' }
    })
    const current = wrapper.findAll('[aria-current="page"]')

    expect(current).toHaveLength(1)
    expect(current[0]?.attributes('href')).toBe('/feed')

    wrapper.unmount()
  })
})
