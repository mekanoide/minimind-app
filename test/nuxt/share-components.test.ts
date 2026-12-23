import { describe, expect, it } from 'vite-plus/test'
import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import ShareLinkCard from '../../app/components/share/LinkCard.vue'

mockNuxtImport('useI18n', () => () => ({
  t: (key: string) => key
}))
mockNuxtImport('useToast', () => () => ({ add: () => {} }))

const link = {
  id: 'inv-1',
  status: 'active' as const,
  expiresAt: '2026-12-31T10:00:00.000Z',
  uses: 0,
  maxUses: 5,
  url: 'https://minimind.test/join#inv-1:token'
}

describe('ShareLinkCard', () => {
  it('creates links and shows compact rows with copy and delete actions', async () => {
    const wrapper = await mountSuspended(ShareLinkCard, {
      props: {
        activeLinks: [link],
        isOffline: false
      }
    })
    await flushPromises()

    const buttons = wrapper.findAll('button')
    expect(wrapper.text()).toContain(link.url)
    expect(wrapper.text()).not.toContain('sharing.links.expires')
    expect(buttons.some((button) => button.attributes('aria-label') === 'sharing.links.copy')).toBe(
      true
    )
    const remove = buttons.find(
      (button) => button.attributes('aria-label') === 'delete'
    )
    await remove?.trigger('click')
    expect(wrapper.emitted('revoke')).toEqual([['inv-1']])

    const create = buttons.find((button) => button.text() === 'sharing.links.create')
    await create?.trigger('click')
    expect(wrapper.emitted('create')).toHaveLength(1)
    wrapper.unmount()
  })
})
