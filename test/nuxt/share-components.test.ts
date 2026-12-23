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
  it('confirms revoking inline instead of emitting immediately', async () => {
    const wrapper = await mountSuspended(ShareLinkCard, {
      props: {
        activeLinks: [link],
        pastLinks: [],
        isOffline: false
      }
    })
    await flushPromises()

    const revoke = wrapper
      .findAll('button')
      .find((button) => button.text() === 'sharing.links.revoke')
    await revoke?.trigger('click')
    expect(wrapper.emitted('revoke')).toBeUndefined()
    expect(wrapper.text()).toContain('sharing.links.revoke_confirm')

    const confirm = wrapper
      .findAll('button')
      .filter((button) => button.text() === 'sharing.links.revoke')
      .at(-1)
    await confirm?.trigger('click')
    expect(wrapper.emitted('revoke')).toEqual([['inv-1']])
    wrapper.unmount()
  })
})
