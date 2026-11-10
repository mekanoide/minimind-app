const FAVICON_PATH =
  'M0 18C0 13.5817 3.58172 10 8 10C12.4183 10 16 13.5817 16 18L21.6569 12.3431C23.1571 10.8429 25.192 10 27.3137 10H28C32.4183 10 36 13.5817 36 18L41.6569 12.3431C43.1571 10.8429 45.192 10 47.3137 10H48C52.4183 10 56 13.5817 56 18V38C56 42.4183 52.4183 46 48 46C43.5817 46 40 42.4183 40 38V23.4242C40 21.4225 37.5799 20.4201 36.1645 21.8355C36.0592 21.9408 36 22.0837 36 22.2327V34C36 38.4183 32.4183 42 28 42C23.5817 42 20 38.4183 20 34V23.4242C20 21.4225 17.5799 20.4201 16.1645 21.8355C16.0592 21.9408 16 22.0837 16 22.2327V30C16 34.4183 12.4183 38 8 38C3.58172 38 0 34.4183 0 30V18Z'

/**
 * The favicon as a data URI.
 *
 * The colour is written into the SVG: a favicon is loaded as an image
 * document, where `currentColor` has no inherited colour and paints black.
 */
export function faviconDataUri(color: string): string {
  const svg = `<svg width="56" height="56" viewBox="0 0 56 56" xmlns="http://www.w3.org/2000/svg"><path fill="${color}" d="${FAVICON_PATH}" /></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

/**
 * Points every icon link at `color`.
 *
 * The head is rendered twice — the SSR markup and the re-rendered tags after
 * hydration — so more than one `rel="icon"` can coexist. The browser follows
 * the last one, so leaving any of them behind means it wins with whatever
 * colour it was rendered with.
 */
export function applyFaviconColor(color: string): void {
  const href = faviconDataUri(color)
  const links = Array.from(
    document.querySelectorAll<HTMLLinkElement>("link[rel~='icon']")
  )

  if (links.length === 0) {
    const link = document.createElement('link')
    link.rel = 'icon'
    link.type = 'image/svg+xml'
    link.href = href
    document.head.append(link)
    return
  }

  for (const link of links) {
    if (link.getAttribute('type') !== 'image/svg+xml') {
      link.type = 'image/svg+xml'
    }
    // Guarded so the head observer cannot retrigger itself forever.
    if (link.getAttribute('href') !== href) link.href = href
  }
}

/**
 * `--ui-primary` is a chain of custom properties (`var(--color-context-NN)`),
 * and a favicon cannot carry `var()` references. A real property makes the
 * browser resolve the chain, and its computed value is always absolute.
 *
 * Returns an empty string while the palette is not available yet.
 */
function resolvePrimaryColor(): string {
  const rootStyle = getComputedStyle(document.documentElement)
  if (!rootStyle.getPropertyValue('--ui-primary').trim()) return ''

  const probe = document.createElement('span')
  probe.style.cssText =
    'position:absolute;width:0;height:0;visibility:hidden;color:var(--ui-primary)'
  document.body.append(probe)
  const color = getComputedStyle(probe).color
  probe.remove()
  return color
}

export const useDynamicFavicon = () => {
  if (!import.meta.client) return

  const update = () => {
    const color = resolvePrimaryColor()
    if (!color) return
    applyFaviconColor(color)
  }

  onMounted(() => {
    update()

    const observer = new MutationObserver(update)
    // `style`: the active context writes --ui-primary inline.
    // `class`: the dark palette swaps the context colours.
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style', 'class']
    })
    // The head is re-rendered after hydration; catch the icon links that
    // arrive late instead of trusting the ones rendered on the server.
    observer.observe(document.head, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['href', 'rel', 'type']
    })

    onUnmounted(() => observer.disconnect())
  })
}
