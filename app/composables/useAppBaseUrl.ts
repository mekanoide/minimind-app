/**
 * Public origin for links that leave the app, such as share links.
 *
 * Uses `NUXT_PUBLIC_APP_URL` so links are stable per environment (localhost,
 * staging, production). Only when it is not configured, falls back to the
 * current browser origin for local development.
 */
export function useAppBaseUrl(): string {
  const configured = useRuntimeConfig().public.appUrl?.trim()

  if (configured) {
    return configured.replace(/\/$/, '')
  }

  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin
  }

  return ''
}
