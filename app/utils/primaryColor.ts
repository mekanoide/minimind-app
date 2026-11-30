/**
 * `--ui-primary` is a chain of custom properties (`var(--color-context-NN)`),
 * and a consumer that is not CSS — a favicon image, a meta tag — cannot carry
 * `var()` references. A real property makes the browser resolve the chain, and
 * its computed value is always absolute.
 *
 * Returns an empty string while the palette is not available yet.
 */
export function resolvePrimaryColor(): string {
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
