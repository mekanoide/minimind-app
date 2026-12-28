import { beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { computed, ref } from 'vue'
import type { Ref } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { BillingError } from '../../app/services/billing'
import { FREE_ENTITLEMENT } from '../../app/services/subscription'
import type { Entitlement } from '../../app/services/subscription'

type SubscriptionRefs = {
  entitlement: Ref<Entitlement>
  loaded: Ref<boolean>
  loading: Ref<boolean>
  error: Ref<string | null>
}

const ACTIVE: Entitlement = {
  status: 'active',
  hasSyncAccess: true,
  currentPeriodEnd: '2027-12-28T00:00:00.000Z',
  cancelAtPeriodEnd: false,
  canceledAt: null
}

const hoisted = vi.hoisted(() => ({
  entitlement: {
    status: 'free',
    hasSyncAccess: false,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    canceledAt: null
  } as Entitlement,
  loaded: true,
  loading: false,
  error: null as string | null,
  subscriptionRefs: null as SubscriptionRefs | null,
  billing: {
    startCheckout: vi.fn(),
    cancelSubscription: vi.fn(),
    reactivateSubscription: vi.fn()
  },
  openConfirmation: vi.fn(),
  toastAdd: vi.fn(),
  refresh: vi.fn(),
  syncAll: vi.fn(),
  route: { query: {} as Record<string, string> }
}))

mockNuxtImport('useI18n', () => () => ({
  t: (key: string, params?: Record<string, string>) =>
    params?.date ? `${key}:${params.date}` : key,
  locale: ref('en-GB')
}))
mockNuxtImport('useRoute', () => () => hoisted.route)
mockNuxtImport('useConfirmation', () => () => ({
  openConfirmation: hoisted.openConfirmation
}))
mockNuxtImport('useToast', () => () => ({ add: hoisted.toastAdd }))
mockNuxtImport('useBilling', () => () => hoisted.billing)
mockNuxtImport('useSpaceContentSync', () => () => ({
  syncAll: hoisted.syncAll
}))
mockNuxtImport('useSubscription', () => {
  const entitlement = ref<Entitlement>(hoisted.entitlement)
  const loaded = ref(hoisted.loaded)
  const loading = ref(hoisted.loading)
  const error = ref<string | null>(hoisted.error)
  hoisted.subscriptionRefs = { entitlement, loaded, loading, error }
  return () => ({
    entitlement: computed(() => entitlement.value),
    status: computed(() => entitlement.value.status),
    hasSyncAccess: computed(() => entitlement.value.hasSyncAccess),
    loading: computed(() => loading.value),
    loaded: computed(() => loaded.value),
    error: computed(() => error.value),
    refresh: hoisted.refresh
  })
})

import AccountSyncSection from '../../app/components/account/SyncSection.vue'

function setEntitlement(
  entitlement: Entitlement,
  overrides: {
    loaded?: boolean
    loading?: boolean
    error?: string | null
  } = {}
): void {
  const refs = hoisted.subscriptionRefs
  if (!refs) throw new Error('subscription mock is not initialised')
  refs.entitlement.value = entitlement
  refs.loaded.value = overrides.loaded ?? true
  refs.loading.value = overrides.loading ?? false
  refs.error.value = overrides.error ?? null
}

async function mountSection() {
  const wrapper = await mountSuspended(AccountSyncSection)
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  vi.clearAllMocks()
  hoisted.route = { query: {} }
  hoisted.billing.startCheckout.mockReset()
  hoisted.billing.cancelSubscription.mockReset()
  hoisted.billing.reactivateSubscription.mockReset()
  hoisted.openConfirmation.mockReset()
  hoisted.openConfirmation.mockResolvedValue(true)
  hoisted.refresh.mockReset()
  hoisted.refresh.mockResolvedValue(FREE_ENTITLEMENT)
  hoisted.syncAll.mockReset()
  hoisted.toastAdd.mockReset()
  setEntitlement(FREE_ENTITLEMENT)
})

describe('AccountSyncSection', () => {
  it('shows loading and load-error states with a refresh path', async () => {
    setEntitlement(FREE_ENTITLEMENT, { loaded: false, loading: true })
    const loading = await mountSection()
    expect(loading.text()).toContain('billing.loading')
    loading.unmount()

    setEntitlement(FREE_ENTITLEMENT, {
      loaded: false,
      loading: false,
      error: 'subscription.errors.load_failed'
    })
    const failed = await mountSection()
    expect(failed.text()).toContain('billing.errors.load_failed')
    const retry = failed.findAll('button').find((button) => button.text() === 'billing.refresh')
    await retry?.trigger('click')
    expect(hoisted.refresh).toHaveBeenCalledTimes(1)
    failed.unmount()
  })

  it('offers Upgrade with the price and calls checkout for a Free Account', async () => {
    hoisted.billing.startCheckout.mockRejectedValue(new BillingError('network_error'))
    const wrapper = await mountSection()

    expect(wrapper.text()).toContain('billing.states.free_title')
    expect(wrapper.text()).toContain('billing.price')
    const upgrade = wrapper.findAll('button').find((button) => button.text() === 'billing.upgrade')
    await upgrade?.trigger('click')
    await flushPromises()

    expect(hoisted.billing.startCheckout).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('billing.errors.network_error')
    expect(hoisted.toastAdd).toHaveBeenCalled()
    wrapper.unmount()
  })

  it('redirects to the hosted checkout URL returned by the billing service', async () => {
    const assign = vi.spyOn(window.location, 'assign').mockImplementation(() => {})
    hoisted.billing.startCheckout.mockResolvedValue({
      url: 'https://pay.paddle.test/checkout'
    })
    const wrapper = await mountSection()

    const upgrade = wrapper.findAll('button').find((button) => button.text() === 'billing.upgrade')
    await upgrade?.trigger('click')
    await flushPromises()

    expect(assign).toHaveBeenCalledWith('https://pay.paddle.test/checkout')
    assign.mockRestore()
    wrapper.unmount()
  })

  it('shows resubscribe copy for a lapsed Subscription', async () => {
    setEntitlement({
      status: 'free',
      hasSyncAccess: false,
      currentPeriodEnd: '2026-12-01T00:00:00.000Z',
      cancelAtPeriodEnd: false,
      canceledAt: '2026-11-01T00:00:00.000Z'
    })
    const wrapper = await mountSection()

    expect(wrapper.text()).toContain('billing.states.lapsed_title')
    expect(
      wrapper.findAll('button').some((button) => button.text() === 'billing.resubscribe')
    ).toBe(true)
    wrapper.unmount()
  })

  it('cancels an active Subscription after confirmation and refreshes', async () => {
    hoisted.billing.cancelSubscription.mockResolvedValue({
      endsAt: ACTIVE.currentPeriodEnd
    })
    hoisted.refresh.mockResolvedValue({
      ...ACTIVE,
      status: 'cancel_scheduled',
      cancelAtPeriodEnd: true
    })
    setEntitlement(ACTIVE)
    const wrapper = await mountSection()

    expect(wrapper.text()).toContain('billing.states.active_renews')
    const cancel = wrapper
      .findAll('button')
      .find((button) => button.text() === 'billing.actions.cancel')
    await cancel?.trigger('click')
    await flushPromises()

    expect(hoisted.openConfirmation).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'billing.actions.cancel_confirm_title'
      })
    )
    expect(hoisted.billing.cancelSubscription).toHaveBeenCalledTimes(1)
    expect(hoisted.refresh).toHaveBeenCalledTimes(1)
    expect(hoisted.toastAdd).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'billing.actions.cancel_success' })
    )
    wrapper.unmount()
  })

  it('reports a failed cancellation without pretending it succeeded', async () => {
    hoisted.billing.cancelSubscription.mockRejectedValue(new BillingError('paddle_error', 502))
    setEntitlement(ACTIVE)
    const wrapper = await mountSection()

    const cancel = wrapper
      .findAll('button')
      .find((button) => button.text() === 'billing.actions.cancel')
    await cancel?.trigger('click')
    await flushPromises()

    expect(hoisted.refresh).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('billing.errors.paddle_error')
    expect(hoisted.toastAdd).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'billing.toasts.cancel_failed' })
    )
    wrapper.unmount()
  })

  it('does not cancel when the confirmation is dismissed', async () => {
    hoisted.openConfirmation.mockResolvedValue(false)
    setEntitlement(ACTIVE)
    const wrapper = await mountSection()

    const cancel = wrapper
      .findAll('button')
      .find((button) => button.text() === 'billing.actions.cancel')
    await cancel?.trigger('click')
    await flushPromises()

    expect(hoisted.billing.cancelSubscription).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('reactivates a cancellation-scheduled Subscription', async () => {
    hoisted.billing.reactivateSubscription.mockResolvedValue({ success: true })
    hoisted.refresh.mockResolvedValue(ACTIVE)
    setEntitlement({
      ...ACTIVE,
      status: 'cancel_scheduled',
      cancelAtPeriodEnd: true
    })
    const wrapper = await mountSection()

    expect(wrapper.text()).toContain('billing.states.cancel_description')
    const reactivate = wrapper
      .findAll('button')
      .find((button) => button.text() === 'billing.actions.reactivate')
    await reactivate?.trigger('click')
    await flushPromises()

    expect(hoisted.billing.reactivateSubscription).toHaveBeenCalledTimes(1)
    expect(hoisted.refresh).toHaveBeenCalledTimes(1)
    expect(hoisted.toastAdd).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'billing.actions.reactivate_success' })
    )
    wrapper.unmount()
  })

  it('explains past-due retries without offering Reactivate', async () => {
    setEntitlement({
      ...ACTIVE,
      status: 'past_due'
    })
    const wrapper = await mountSection()

    expect(wrapper.text()).toContain('billing.states.past_due_title')
    expect(
      wrapper.findAll('button').some((button) => button.text() === 'billing.actions.reactivate')
    ).toBe(false)
    expect(
      wrapper.findAll('a').some((link) => link.attributes('href') === 'mailto:hello@minimind.es')
    ).toBe(true)
    wrapper.unmount()
  })

  it('shows the grandfathered state without cancel controls', async () => {
    setEntitlement({
      status: 'grandfathered',
      hasSyncAccess: true,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      canceledAt: null
    })
    const wrapper = await mountSection()

    expect(wrapper.text()).toContain('billing.states.grandfathered_title')
    expect(
      wrapper.findAll('button').some((button) => button.text() === 'billing.actions.cancel')
    ).toBe(false)
    wrapper.unmount()
  })

  it('waits for webhook confirmation after checkout and refreshes on demand', async () => {
    hoisted.route = { query: { billing: 'success' } }
    const wrapper = await mountSection()

    expect(wrapper.text()).toContain('billing.pending_title')
    expect(hoisted.refresh).toHaveBeenCalledTimes(1)

    const refreshButton = wrapper
      .findAll('button')
      .find((button) => button.text() === 'billing.refresh')
    await refreshButton?.trigger('click')
    await flushPromises()
    expect(hoisted.refresh).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('runs a sync pass once the webhook confirms access on return', async () => {
    hoisted.route = { query: { billing: 'success' } }
    hoisted.refresh.mockImplementation(async () => {
      const refs = hoisted.subscriptionRefs
      if (refs) {
        refs.entitlement.value = ACTIVE
        refs.loaded.value = true
      }
      return ACTIVE
    })
    const wrapper = await mountSection()

    expect(wrapper.text()).not.toContain('billing.pending_title')
    expect(wrapper.text()).toContain('billing.states.active_title')
    expect(hoisted.syncAll).toHaveBeenCalledWith({ announce: false })
    wrapper.unmount()
  })
})
