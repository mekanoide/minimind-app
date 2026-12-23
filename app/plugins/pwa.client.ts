/*
 * Keeps the service worker's navigation cache warm and checks for updates when
 * the user returns to the app.
 *
 * HTML is not precached (Workbox would serve it cache-first), so the
 * NetworkFirst route handles navigations. Warm each visited page so an offline
 * launch or reload still has an app shell.
 */
const PAGES_CACHE = 'pages-cache'

export default defineNuxtPlugin(() => {
  if (!('serviceWorker' in navigator)) return

  const router = useRouter()
  const warmed = new Set<string>()
  let warming = false

  async function warmPage(url = window.location.href): Promise<void> {
    if (warming || !navigator.onLine) return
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
