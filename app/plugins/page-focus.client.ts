/*
 * Routes focus to the page's marked heading after a client-side navigation.
 *
 * A view transition animates a snapshot and unmounts the element the user
 * activated, so focus falls back to `document.body`: keyboard and screen
 * reader users lose their place and have to tab from the top of the page. Only
 * pages that opt in with `data-page-title` on their heading are touched.
 */
export default defineNuxtPlugin(() => {
  const router = useRouter()
  let pendingFirstNavigation = true

  router.afterEach((to, from) => {
    /* The initial render has no previous page and must not steal focus. */
    if (pendingFirstNavigation) {
      pendingFirstNavigation = false
      return
    }

    if (!from.name || to.path === from.path) return

    nextTick(() => {
      nextTick(() => {
        document
          .querySelector<HTMLElement>('[data-page-title]')
          ?.focus({ preventScroll: true })
      })
    })
  })
})
