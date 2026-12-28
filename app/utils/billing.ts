import { BillingError } from '../services/billing'

/** Maps a billing failure to the i18n key the UI displays. */
export function billingErrorKey(cause: unknown): string {
  if (cause instanceof BillingError) return `billing.errors.${cause.code}`
  return 'billing.errors.unknown'
}
