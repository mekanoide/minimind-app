/**
 * Client for the standalone Minimind billing service.
 *
 * Framework-agnostic: the base URL, session token and `fetch` are injected so
 * the service can be unit-tested. Every authenticated call carries the Account
 * JWT; the billing service is the only component that talks to Paddle.
 */

export type BillingErrorCode =
  | 'not_configured'
  | 'unauthorized'
  | 'already_subscribed'
  | 'paddle_error'
  | 'no_subscription'
  | 'network_error'
  | 'invalid_response'
  | 'unknown'

export class BillingError extends Error {
  code: BillingErrorCode
  status: number | null

  constructor(code: BillingErrorCode, status: number | null = null) {
    super(code)
    this.name = 'BillingError'
    this.code = code
    this.status = status
  }
}

export type BillingRequestContext = {
  baseUrl: string
  accessToken: string
  fetch?: typeof fetch
}

const DIRECT_ERROR_CODES = new Set<BillingErrorCode>([
  'unauthorized',
  'already_subscribed',
  'paddle_error',
  'no_subscription'
])

function normalizeBaseUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '')
  if (!trimmed) throw new BillingError('not_configured')

  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new BillingError('not_configured')
    }
  } catch (cause) {
    if (cause instanceof BillingError) throw cause
    throw new BillingError('not_configured')
  }

  return trimmed
}

function mapErrorCode(serverCode: string, status: number): BillingErrorCode {
  if (DIRECT_ERROR_CODES.has(serverCode as BillingErrorCode)) {
    return serverCode as BillingErrorCode
  }
  if (status === 401) return 'unauthorized'
  if (status === 404) return 'no_subscription'
  if (status === 409) return 'already_subscribed'
  return 'unknown'
}

async function request<T>(path: string, context: BillingRequestContext): Promise<T> {
  const baseUrl = normalizeBaseUrl(context.baseUrl)
  const fetcher = context.fetch ?? fetch

  let response: Response
  try {
    response = await fetcher(`${baseUrl}${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${context.accessToken}`
      }
    })
  } catch {
    throw new BillingError('network_error')
  }

  let payload: unknown = null
  try {
    payload = await response.json()
  } catch {
    // A non-JSON body is reported below as an unexpected response.
  }

  if (!response.ok) {
    const serverCode =
      payload && typeof payload === 'object' && 'error' in payload
        ? String((payload as { error?: unknown }).error ?? '')
        : ''
    throw new BillingError(mapErrorCode(serverCode, response.status), response.status)
  }

  if (!payload || typeof payload !== 'object') {
    throw new BillingError('invalid_response', response.status)
  }

  return payload as T
}

/** Creates a hosted Paddle checkout transaction and returns its URL. */
export async function createCheckoutSession(
  context: BillingRequestContext
): Promise<{ url: string }> {
  const payload = await request<{ url?: unknown }>('/api/checkout', context)
  if (typeof payload.url !== 'string' || !/^https?:\/\//i.test(payload.url)) {
    throw new BillingError('invalid_response')
  }
  return { url: payload.url }
}

/** Schedules cancellation at the end of the current paid period. */
export async function cancelSubscription(
  context: BillingRequestContext
): Promise<{ endsAt: string | null }> {
  const payload = await request<{ endsAt?: unknown }>('/api/subscription/cancel', context)
  return {
    endsAt: typeof payload.endsAt === 'string' ? payload.endsAt : null
  }
}

/** Clears a scheduled cancellation and restores the active Subscription. */
export async function reactivateSubscription(
  context: BillingRequestContext
): Promise<{ success: true }> {
  const payload = await request<{ success?: unknown }>('/api/subscription/reactivate', context)
  if (payload.success !== true) throw new BillingError('invalid_response')
  return { success: true }
}
