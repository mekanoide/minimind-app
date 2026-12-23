import { beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { createPinia, setActivePinia } from 'pinia'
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
  openJoinEnvelope: vi.fn(),
  completeJoin: vi.fn(),
  adoptJoinedSpace: vi.fn(),
  generateSpaceAlias: vi.fn(() => 'green owl')
}))

vi.mock('../../app/services/sharing', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../app/services/sharing')>()
  return {
    ...actual,
    ensureSharingIdentity: hoisted.ensureSharingIdentity,
    requestJoin: hoisted.requestJoin,
    getJoinRequest: hoisted.getJoinRequest,
    findOwnJoinRequest: hoisted.findOwnJoinRequest,
    openJoinEnvelope: hoisted.openJoinEnvelope,
    completeJoin: hoisted.completeJoin
  }
})
vi.mock('../../app/services/shared-spaces', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../app/services/shared-spaces')>()
  return { ...actual, adoptJoinedSpace: hoisted.adoptJoinedSpace }
})
vi.mock('../../app/utils/passphrase-cache', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../app/utils/passphrase-cache')>()
  return { ...actual, loadPassphraseKey: hoisted.loadPassphraseKey }
})
vi.mock('../../app/utils/sharing-crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../app/utils/sharing-crypto')>()
  return {
    ...actual,
    generateSpaceAlias: hoisted.generateSpaceAlias
  }
})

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
  props: { label: String, loading: Boolean, to: String },
  emits: ['click'],
  template: `
    <a v-if="to" :href="to" @click="$emit('click')">{{ label }}</a>
    <button v-else :disabled="loading" @click="$emit('click')">{{ label }}</button>
  `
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

function requestInSession() {
  inviteInSession()
  sessionStorage.setItem(JOIN_REQUEST_KEY, 'request-1')
}

function joinRequest(status: string) {
  return {
    id: 'request-1',
    invitation_id: 'inv-1',
    space_id: 'space-1',
    alias: 'green owl',
    fingerprint_hash: 'hash',
    status,
    created_at: '2026-12-23T10:00:00.000Z'
  }
}

beforeEach(() => {
  setActivePinia(createPinia())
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
  hoisted.getJoinRequest.mockResolvedValue(joinRequest('pending'))
  hoisted.openJoinEnvelope.mockResolvedValue({ dek: {} as CryptoKey, epoch: 1 })
  hoisted.completeJoin.mockResolvedValue('membership-1')
  hoisted.adoptJoinedSpace.mockResolvedValue({})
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
    expect(wrapper.text()).not.toContain('share your fingerprint')
    expect(wrapper.get('a').attributes('href')).toBe('/')
    expect(wrapper.get('a').text()).toBe('back_home')
    expect(wrapper.text()).not.toContain('sharing.error')
    expect(hoisted.getJoinRequest).not.toHaveBeenCalled()

    wrapper.unmount()
  })

  it('shows the waiting room when a stored request is still pending', async () => {
    requestInSession()
    hoisted.user = { sub: 'user-1' }
    const wrapper = await mountPage()
    await flushPromises()

    expect(hoisted.getJoinRequest).toHaveBeenCalledWith(expect.anything(), 'request-1')
    expect(wrapper.text()).toContain('join.waiting')
    expect(wrapper.get('a').attributes('href')).toBe('/')
    expect(hoisted.navigateTo).not.toHaveBeenCalled()

    wrapper.unmount()
  })

  it('finishes an approved request on return and goes home', async () => {
    requestInSession()
    hoisted.user = { sub: 'user-1' }
    hoisted.getJoinRequest.mockResolvedValue(joinRequest('approved'))
    const wrapper = await mountPage()
    await flushPromises()

    expect(hoisted.openJoinEnvelope).toHaveBeenCalledWith(expect.anything(), {
      requestId: 'request-1',
      invitationId: 'inv-1',
      token: 'tok-1'
    })
    expect(hoisted.completeJoin).toHaveBeenCalledWith(expect.anything(), {
      requestId: 'request-1',
      dek: expect.anything(),
      publicKey: 'public-key'
    })
    expect(hoisted.adoptJoinedSpace).toHaveBeenCalled()
    expect(sessionStorage.getItem(JOIN_REQUEST_KEY)).toBeNull()
    expect(sessionStorage.getItem(JOIN_INTENT_KEY)).toBeNull()
    expect(hoisted.navigateTo).toHaveBeenCalledWith('/')

    wrapper.unmount()
  })

  it('shows the declined state when a stored request was rejected', async () => {
    requestInSession()
    hoisted.user = { sub: 'user-1' }
    hoisted.getJoinRequest.mockResolvedValue(joinRequest('rejected'))
    const wrapper = await mountPage()
    await flushPromises()

    expect(wrapper.text()).toContain('join.rejected')
    expect(sessionStorage.getItem(JOIN_REQUEST_KEY)).toBeNull()
    expect(sessionStorage.getItem(JOIN_INTENT_KEY)).toBeNull()
    expect(hoisted.navigateTo).not.toHaveBeenCalled()

    wrapper.unmount()
  })
})
