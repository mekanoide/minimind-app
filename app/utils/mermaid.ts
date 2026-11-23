import type { Mermaid } from 'mermaid'

/**
 * `mermaid` is ~3 MB of diagram parsers and renderers. It is imported
 * dynamically so it only reaches a page that actually contains a diagram.
 */
let loaded: Promise<Mermaid> | null = null

function loadMermaid(): Promise<Mermaid> {
  loaded ??= import('mermaid').then(module => module.default)
  return loaded
}

/**
 * Mermaid assigns ids and reads its own global config per call, so renders are
 * serialised instead of racing: the chain keeps the previous failure from
 * blocking the next render.
 */
let queue: Promise<unknown> = Promise.resolve()

const cache = new Map<string, string>()
let counter = 0

/**
 * Renders diagram source to standalone SVG, themed for the current colour mode.
 * Results are cached per theme, so switching back and forth does not re-parse.
 */
export function renderMermaid(code: string): Promise<string> {
  const theme =
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
      ? 'dark'
      : 'default'
  const cacheKey = `${theme}\u0000${code}`
  const cached = cache.get(cacheKey)
  if (cached) return Promise.resolve(cached)

  const run = queue.then(async () => {
    const mermaid = await loadMermaid()
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme,
      // The diagram sits on the app background instead of mermaid's white box.
      fontFamily: 'inherit',
      themeVariables: { background: 'transparent' }
    })
    const { svg } = await mermaid.render(`mermaid-${++counter}`, code)
    cache.set(cacheKey, svg)
    return svg
  })
  queue = run.catch(() => undefined)
  return run
}
