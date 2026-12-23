/*
 * Keeps the service worker's navigation cache warm and checks for updates when
 * the user returns to the app.
 *
 * HTML is not precached (Workbox would serve it cache-first), so the
 * NetworkFirst route handles navigations. Warm each visited page so an offline
 * launch or reload still has an app shell. The cache is scoped to the current
 * build so a cached shell never outlives the chunks it references.
 */
const PAGES_CACHE_PREFIX = 'pages-'

export default defineNuxtPlugin(() => {
  if (!('serviceWorker' in navigator)) return

  const config = useRuntimeConfig()
  const PAGES_CACHE = config.public.pwaPagesCacheName
  const router = useRouter()
  const warmed = new Set<string>()
  let warming = false

  /** Drops caches left by earlier builds once they can no longer be read. */
  async function pruneOldCaches(): Promise<void> {
    if (!('caches' in window)) return
    try {
      const keys = await caches.keys()
      await Promise.all(
        keys
          .filter(
            (key) =>
              key !== PAGES_CACHE &&
              (key.startsWith(PAGES_CACHE_PREFIX) || key === 'static-assets')
          )
          .map((key) => caches.delete(key))
      )
    } catch {
      // Cache cleanup is best-effort; the build-scoped names already keep
      // stale entries out of every lookup.
    }
  }

  async function warmPage(url = window.location.href): Promise<void> {
    if (warming || !navigator.onLine || !('caches' in window)) return
    const key = new URL(url)
    key.hash = ''
    if (warmed.has(key.href)) return
    warming = true
    try {
      const response = await fetch(key.href, {
        headers: { Accept: 'text/html' },
        cache: 'no-cache'
      })
      if (!response.ok) return
      const cache = await caches.open(PAGES_CACHE)
      await cache.put(key.href, response)
      warmed.add(key.href)
    } catch {
      // Offline: keep whatever the cache already holds.
    } finally {
      warming = false
    }
  }

  async function checkForUpdate(): Promise<void> {
    try {
      const registration = await navigator.serviceWorker.getRegistration()
      await registration?.update()
    } catch {
      // A failed check must not disturb the app; the browser retries later.
    }
  }

  void pruneOldCaches()

  // Warm the entry page as soon as it has loaded instead of waiting for the
  // service worker to finish installing its precache, which can take a while
  // on a phone connection.
  if (document.readyState === 'complete') {
    void warmPage()
  } else {
    window.addEventListener('load', () => void warmPage(), { once: true })
  }

  // Retry once the worker is active in case the first attempt failed.
  void navigator.serviceWorker.ready.then(() => warmPage())

  router.afterEach((to) => {
    void warmPage(new URL(to.fullPath, window.location.origin).href)
  })

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return
    void checkForUpdate()
  })

  window.addEventListener('online', () => {
    void warmPage()
  })
})
