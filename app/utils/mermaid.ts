import type { Mermaid } from 'mermaid'
import { normalizeMermaidSource } from './mermaid-fence'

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
 *
 * The source is normalised first: an editor may hold a pasted fence around it,
 * and Mermaid rejects that with "Syntax error in text".
 */
export function renderMermaid(source: string): Promise<string> {
  const code = normalizeMermaidSource(source)
  if (!code) return Promise.reject(new Error('empty_diagram'))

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
      /* Mermaid draws its error diagram into the body and leaves it there
         unless this is on; the callers render the failure themselves. */
      suppressErrorRendering: true,
      // The diagram sits on the app background instead of mermaid's white box.
      fontFamily: 'inherit',
      themeVariables: { background: 'transparent' }
    })
    const { svg } = await mermaid.render(`mermaid-${++counter}`, code)
    cache.set(cacheKey, svg)
    return svg
  })
  queue = run.catch(() => undefined)
  return run.catch((error: unknown) => {
    console.warn('[mermaid] Could not render the diagram:', error, code)
    throw error
  })
}
