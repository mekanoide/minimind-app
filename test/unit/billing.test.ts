import { describe, expect, it, vi } from 'vite-plus/test'
import {
  BillingError,
  cancelSubscription,
  createCheckoutSession,
  reactivateSubscription
} from '../../app/services/billing'
import type { BillingRequestContext } from '../../app/services/billing'
import { billingErrorKey } from '../../app/utils/billing'

function response(status: number, payload: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload
  } as Response
}

function context(fetcher: typeof fetch): BillingRequestContext {
  return {
    baseUrl: 'https://api.minimind.test/',
    accessToken: 'jwt-token',
    fetch: fetcher
  }
}

describe('billing service client', () => {
  it('creates a checkout transaction with the session JWT', async () => {
    const fetcher = vi.fn(async () => response(200, { url: 'https://pay.paddle.test/checkout' }))

    const result = await createCheckoutSession(context(fetcher))

    expect(result).toEqual({ url: 'https://pay.paddle.test/checkout' })
    expect(fetcher).toHaveBeenCalledWith('https://api.minimind.test/api/checkout', {
      method: 'POST',
      headers: { Authorization: 'Bearer jwt-token' }
    })
  })

  it('rejects a missing or invalid billing base URL without calling fetch', async () => {
    const fetcher = vi.fn()

    await expect(
      createCheckoutSession({ baseUrl: '', accessToken: 'jwt', fetch: fetcher })
    ).rejects.toMatchObject({ code: 'not_configured' })
    await expect(
      createCheckoutSession({
        baseUrl: 'not a url',
        accessToken: 'jwt',
        fetch: fetcher
      })
    ).rejects.toMatchObject({ code: 'not_configured' })
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('maps server and transport failures to stable error codes', async () => {
    const cases: Array<[number, unknown, string]> = [
      [409, { error: 'already_subscribed' }, 'already_subscribed'],
      [401, { error: 'unauthorized' }, 'unauthorized'],
      [502, { error: 'paddle_error' }, 'paddle_error'],
      [404, { error: 'no_subscription' }, 'no_subscription'],
      [500, { error: 'internal_error' }, 'unknown'],
      [403, { error: 'origin_not_allowed' }, 'unknown']
    ]

    for (const [status, payload, code] of cases) {
      const fetcher = vi.fn(async () => response(status, payload))
      await expect(createCheckoutSession(context(fetcher))).rejects.toMatchObject({
        code
      })
    }

    const offline = vi.fn(async () => {
      throw new Error('offline')
    })
    await expect(createCheckoutSession(context(offline))).rejects.toMatchObject({
      code: 'network_error'
    })
  })

  it('rejects an unexpected checkout response', async () => {
    const fetcher = vi.fn(async () => response(200, { url: 'javascript:alert(1)' }))

    await expect(createCheckoutSession(context(fetcher))).rejects.toMatchObject({
      code: 'invalid_response'
    })
  })

  it('schedules cancellation and reads the end date', async () => {
    const fetcher = vi.fn(async () => response(200, { endsAt: '2027-12-28T00:00:00.000Z' }))

    const result = await cancelSubscription(context(fetcher))

    expect(result).toEqual({ endsAt: '2027-12-28T00:00:00.000Z' })
    expect(fetcher).toHaveBeenCalledWith(
      'https://api.minimind.test/api/subscription/cancel',
      expect.objectContaining({ method: 'POST' })
    )
  })

  it('reactivates a Subscription and validates the response', async () => {
    const ok = vi.fn(async () => response(200, { success: true }))
    await expect(reactivateSubscription(context(ok))).resolves.toEqual({
      success: true
    })

    const invalid = vi.fn(async () => response(200, { success: false }))
    await expect(reactivateSubscription(context(invalid))).rejects.toMatchObject({
      code: 'invalid_response'
    })
  })

  it('maps billing errors to i18n keys', () => {
    expect(billingErrorKey(new BillingError('already_subscribed'))).toBe(
      'billing.errors.already_subscribed'
    )
    expect(billingErrorKey(new Error('boom'))).toBe('billing.errors.unknown')
  })
})
