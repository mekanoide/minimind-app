import { beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { defineComponent, ref } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { JOIN_INTENT_KEY, JOIN_REQUEST_KEY } from '../../app/constants/join'

const hoisted = vi.hoisted(() => ({
  user: null as { sub?: string } | null,
  sessionUserId: null as string | null,
  navigateTo: vi.fn(),
  loadPassphraseKey: vi.fn(),
  ensureSharingIdentity: vi.fn(),
  requestJoin: vi.fn(),
  getJoinRequest: vi.fn(),
  findOwnJoinRequest: vi.fn(),
  watchJoinRequests: vi.fn(() => () => {}),
  generateSpaceAlias: vi.fn(() => 'green owl'),
  fingerprintHash: vi.fn(async () => 'hash'),
  fingerprintWords: vi.fn(() => ['pine', 'sable', 'cloud', 'hazel'])
}))

vi.mock('../../app/services/sharing', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../app/services/sharing')>()
  return {
    ...actual,
    ensureSharingIdentity: hoisted.ensureSharingIdentity,
    requestJoin: hoisted.requestJoin,
    getJoinRequest: hoisted.getJoinRequest,
    findOwnJoinRequest: hoisted.findOwnJoinRequest
  }
})
vi.mock('../../app/services/sharing-realtime', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../app/services/sharing-realtime')>()
  return { ...actual, watchJoinRequests: hoisted.watchJoinRequests }
})
vi.mock('../../app/services/shared-spaces', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../app/services/shared-spaces')>()
  return { ...actual, adoptJoinedSpace: vi.fn() }
})
vi.mock('../../app/utils/passphrase-cache', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../app/utils/passphrase-cache')>()
  return { ...actual, loadPassphraseKey: hoisted.loadPassphraseKey }
})
vi.mock('../../app/utils/sharing-crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../app/utils/sharing-crypto')>()
  return {
    ...actual,
    fingerprintHash: hoisted.fingerprintHash,
    fingerprintWords: hoisted.fingerprintWords,
    generateSpaceAlias: hoisted.generateSpaceAlias
  }
})
vi.mock('../../app/composables/useClipboardCopy', () => ({
  useClipboardCopy: () => ({ copy: vi.fn() })
}))

mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key }))
mockNuxtImport('useRoute', () => () => ({ query: {}, hash: '' }))
mockNuxtImport('useSupabaseUser', () => () => ref(hoisted.user))
mockNuxtImport('useSupabaseClient', () => () => ({
  auth: {
    getSession: vi.fn(async () => ({
      data: {
        session: hoisted.sessionUserId ? { user: { id: hoisted.sessionUserId } } : null
      }
    }))
  }
}))
mockNuxtImport('useDatabase', () => () => ({ db: {} }))
mockNuxtImport('navigateTo', () => hoisted.navigateTo)

import JoinPage from '../../app/pages/join.vue'

const UButtonStub = defineComponent({
  props: { label: String, loading: Boolean },
  emits: ['click'],
  template:
    '<button :disabled="loading" @click="$emit(\'click\')">{{ label }}</button>'
})

function mountPage() {
  return mountSuspended(JoinPage, {
    global: {
      mocks: { $t: (key: string) => key },
      stubs: {
        NuxtLink: { template: '<a><slot /></a>' },
        LogoIcon: true,
        UIcon: true,
        UButton: UButtonStub
      }
    }
  })
}

function inviteInSession() {
  sessionStorage.setItem(
    JOIN_INTENT_KEY,
    JSON.stringify({ invitationId: 'inv-1', token: 'tok-1' })
  )
}

beforeEach(() => {
  sessionStorage.clear()
  window.location.hash = ''
  vi.clearAllMocks()
  hoisted.user = null
  hoisted.sessionUserId = null
  hoisted.loadPassphraseKey.mockResolvedValue({} as CryptoKey)
  hoisted.ensureSharingIdentity.mockResolvedValue({
    publicKey: 'public-key',
    privateKey: {} as CryptoKey
  })
  hoisted.requestJoin.mockResolvedValue('request-1')
  hoisted.watchJoinRequests.mockReturnValue(() => {})
  hoisted.generateSpaceAlias.mockReturnValue('green owl')
})

describe('JoinPage invite', () => {
  it('shows the invitation and a Join button without asking for an alias first', async () => {
    inviteInSession()
    const wrapper = await mountPage()
    await flushPromises()

    expect(wrapper.text()).toContain('join.invited')
    expect(wrapper.text()).toContain('join.invited_body')
    expect(wrapper.get('button').text()).toBe('join.action')
    expect(wrapper.find('input').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('join.loading')

    wrapper.unmount()
  })

  it('sends an unauthenticated visitor to sign in and keeps the invitation', async () => {
    inviteInSession()
    const wrapper = await mountPage()
    await flushPromises()

    await wrapper.get('button').trigger('click')
    await flushPromises()

    expect(hoisted.navigateTo).toHaveBeenCalledWith({
      path: '/auth',
      query: { redirect: '/join' }
    })
    expect(JSON.parse(sessionStorage.getItem(JOIN_INTENT_KEY) ?? '{}')).toEqual({
      invitationId: 'inv-1',
      token: 'tok-1'
    })
    expect(hoisted.requestJoin).not.toHaveBeenCalled()

    wrapper.unmount()
  })

  it('sends the join request to the invitation owner when signed in', async () => {
    inviteInSession()
    hoisted.user = { sub: 'user-1' }
    const wrapper = await mountPage()
    await flushPromises()

    await wrapper.get('button').trigger('click')
    await flushPromises()

    expect(hoisted.ensureSharingIdentity).toHaveBeenCalledWith(
      expect.anything(),
      'user-1',
      expect.anything()
    )
    expect(hoisted.requestJoin).toHaveBeenCalledWith(expect.anything(), {
      invitationId: 'inv-1',
      alias: 'green owl',
      publicKey: 'public-key'
    })
    expect(sessionStorage.getItem(JOIN_REQUEST_KEY)).toBe('request-1')
    expect(wrapper.text()).toContain('join.waiting')
    expect(wrapper.text()).not.toContain('sharing.error')

    wrapper.unmount()
  })

  it('keeps waiting and polling when the realtime watcher fails', async () => {
    inviteInSession()
    hoisted.user = { sub: 'user-1' }
    hoisted.watchJoinRequests.mockImplementation(() => {
      throw new Error('channel already subscribed')
    })
    const wrapper = await mountPage()
    await flushPromises()

    await wrapper.get('button').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('join.waiting')
    expect(wrapper.text()).not.toContain('sharing.error')

    wrapper.unmount()
  })
})
