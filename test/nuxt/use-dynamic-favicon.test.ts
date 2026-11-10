import { beforeEach, describe, expect, it } from 'vite-plus/test'
import {
  applyFaviconColor,
  faviconDataUri
} from '../../app/composables/useDynamicFavicon'

const decode = (href: string) =>
  decodeURIComponent(href.replace(/^data:image\/svg\+xml,/, ''))

const iconLinks = () =>
  Array.from(document.querySelectorAll<HTMLLinkElement>("link[rel~='icon']"))

describe('dynamic favicon', () => {
  beforeEach(() => {
    for (const link of iconLinks()) link.remove()
  })

  it('writes the colour into the SVG instead of relying on currentColor', () => {
    const href = faviconDataUri('rgb(186, 1, 53)')

    expect(href.startsWith('data:image/svg+xml,')).toBe(true)
    const svg = decode(href)
    expect(svg).toContain('fill="rgb(186, 1, 53)"')
    // A favicon is an image document: currentColor paints black there.
    expect(svg).not.toContain('currentColor')
  })

  it('repaints every icon link, including the one re-rendered after hydration', () => {
    const fromConfig = document.createElement('link')
    fromConfig.rel = 'icon'
    fromConfig.href = '/favicon.svg'

    const reRendered = document.createElement('link')
    reRendered.rel = 'icon'
    reRendered.type = 'image/svg+xml'
    reRendered.href =
      'data:image/svg+xml,<svg><path fill="currentColor" /></svg>'

    document.head.append(fromConfig, reRendered)

    applyFaviconColor('#123456')

    const links = iconLinks()
    expect(links).toHaveLength(2)
    for (const link of links) {
      const href = link.getAttribute('href') ?? ''
      expect(href.startsWith('data:image/svg+xml,')).toBe(true)
      expect(decode(href)).toContain('fill="#123456"')
      expect(link.getAttribute('type')).toBe('image/svg+xml')
    }
  })

  it('creates an icon link when the head has none', () => {
    applyFaviconColor('#abcdef')

    const links = iconLinks()
    expect(links).toHaveLength(1)
    expect(decode(links[0]!.getAttribute('href') ?? '')).toContain(
      'fill="#abcdef"'
    )
  })
})
