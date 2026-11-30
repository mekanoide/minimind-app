import { resolvePrimaryColor } from '~/utils/primaryColor'

/**
 * The colour the head renders before the palette resolves. It matches the
 * manifest's `theme_color` so the installed window does not flash a different
 * colour while the app boots. Keep both values in sync.
 */
const FALLBACK_THEME_COLOR = '#18181b'

/**
 * Tints the browser window with the active space colour: the status bar in an
 * Android WebAPK, the status strip in an installed iOS web app and, where the
 * browser honours it, the surrounding chrome in a tab.
 *
 * The tag is declared through `useHead` rather than written into the DOM by
 * hand so Unhead owns it and updates it when the palette changes. The palette
 * resolves through CSS (`light-dark()` inside `--ui-primary`), so the value has
 * to be read from the computed style whenever the space or colour mode changes.
 */
export const useDynamicThemeColor = () => {
  const themeColor = ref(FALLBACK_THEME_COLOR)

  useHead({
    meta: [
      {
        name: 'theme-color',
        content: themeColor
      }
    ]
  })

  onMounted(() => {
    const update = () => {
      const color = resolvePrimaryColor()
      if (!color) return
      themeColor.value = color
    }

    update()

    const observer = new MutationObserver(update)
    // `style`: the active context writes --ui-primary inline.
    // `class`: the dark palette swaps the context colours.
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style', 'class']
    })
    onUnmounted(() => observer.disconnect())
  })
}
