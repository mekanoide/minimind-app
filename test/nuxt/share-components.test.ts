import { describe, expect, it } from 'vite-plus/test'
import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import ShareLinkCard from '../../app/components/share/LinkCard.vue'
import ShareMemberRow from '../../app/components/share/MemberRow.vue'
import UiEditableText from '../../app/components/ui/EditableText.vue'

function translate(key: string, params?: Record<string, unknown>): string {
  return params ? `${key}(${Object.values(params).join(',')})` : key
}

mockNuxtImport('useI18n', () => () => ({
  t: translate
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
    expect(
      buttons.some(
        (button) => button.attributes('aria-label') === 'sharing.links.copy_index(1)'
      )
    ).toBe(true)
    const remove = buttons.find(
      (button) => button.attributes('aria-label') === 'sharing.links.revoke_index(1)'
    )
    await remove?.trigger('click')
    expect(wrapper.emitted('revoke')).toEqual([['inv-1']])

    const create = buttons.find((button) => button.text() === 'sharing.links.create')
    await create?.trigger('click')
    expect(wrapper.emitted('create')).toHaveLength(1)
    wrapper.unmount()
  })

  it('distinguishes the actions of each link', async () => {
    const wrapper = await mountSuspended(ShareLinkCard, {
      props: {
        activeLinks: [link, { ...link, id: 'inv-2', url: 'https://minimind.test/join#inv-2:token' }],
        isOffline: false
      }
    })
    await flushPromises()

    const labels = wrapper.findAll('button').map((button) => button.attributes('aria-label'))
    expect(labels).toContain('sharing.links.copy_index(1)')
    expect(labels).toContain('sharing.links.copy_index(2)')
    expect(labels).toContain('sharing.links.revoke_index(1)')
    expect(labels).toContain('sharing.links.revoke_index(2)')
    wrapper.unmount()
  })
})

const member = {
  membershipId: 'm-1',
  alias: 'blue fox',
  role: 'owner' as const,
  joinedAt: '2026-12-01T10:00:00.000Z',
  fingerprint: 'one two three four',
  isYou: true
}

describe('ShareMemberRow', () => {
  it('edits only the alias and keeps the you marker outside the input', async () => {
    const wrapper = await mountSuspended(ShareMemberRow, {
      props: {
        member,
        canRemove: false,
        canLeave: false,
        canEditAlias: true,
        showFingerprint: true,
        offline: false
      },
      global: { mocks: { $t: (key: string) => key } }
    })
    await flushPromises()

    const editable = wrapper.findComponent(UiEditableText)
    expect(editable.exists()).toBe(true)
    expect(editable.props('modelValue')).toBe('blue fox')
    expect(editable.props('maxlength')).toBe(16)
    expect(wrapper.text()).toContain('(sharing.members.you)')
    expect(editable.text()).not.toContain('sharing.members.you')

    editable.vm.$emit('update:modelValue', '  green owl  ')
    expect(wrapper.emitted('update-alias')).toEqual([['m-1', 'green owl']])

    editable.vm.$emit('update:modelValue', 'a very long alias over 16')
    expect(wrapper.emitted('update-alias')?.at(-1)).toEqual([
      'm-1',
      'a very long alia'
    ])

    editable.vm.$emit('update:modelValue', '   ')
    expect(wrapper.emitted('update-alias')).toHaveLength(2)
    wrapper.unmount()
  })

  it('renders a plain alias when the member cannot be edited', async () => {
    const wrapper = await mountSuspended(ShareMemberRow, {
      props: {
        member: { ...member, membershipId: 'm-2', alias: 'green owl', isYou: false },
        canRemove: true,
        canLeave: false,
        canEditAlias: false,
        showFingerprint: true,
        offline: false
      },
      global: { mocks: { $t: translate } }
    })
    await flushPromises()

    expect(wrapper.findComponent(UiEditableText).exists()).toBe(false)
    expect(wrapper.text()).toContain('green owl')
    expect(wrapper.text()).not.toContain('sharing.members.you')
    expect(
      wrapper.find('button[aria-label="sharing.members.remove_named(green owl)"]').exists()
    ).toBe(true)
    wrapper.unmount()
  })
})
