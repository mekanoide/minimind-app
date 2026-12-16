import { Marked } from 'marked'
import type { Tokens } from 'marked'
import { escapeAttribute, escapeHtml } from './escape-html'
import { findInlineMath, parseBlockMath, renderMathHtml } from './math'
import { findMermaidFenceStart, parseMermaidFence } from './mermaid-fence'
import { JOURNAL_ENTRY_MAX_LENGTH } from '../constants/journal'

/**
 * Read-only Markdown → HTML for the surfaces outside the editor. Their formula
 * and fence syntax comes from the same helpers the editor's tokenizers use, so
 * every surface reads the same documents.
 *
 * What differs is how much room each surface has: the journal shows a `$$…$$`
 * block as display math and leaves diagram rendering to the component that can
 * mount it, while a preview card keeps the formula inline and leaves a
 * ```` ```mermaid ```` fence as code — a card is three clamped lines, an empty
 * diagram container would render nothing there.
 */

function latexOf(token: Tokens.Generic): string {
  return typeof token.latex === 'string' ? token.latex : ''
}

function codeOf(token: Tokens.Generic): string {
  return typeof token.code === 'string' ? token.code : ''
}

const inlineMathExtension = {
  name: 'inlineMath',
  level: 'inline',
  start: (src: string) => src.indexOf('$'),
  tokenizer(src: string) {
    const match = findInlineMath(src)
    if (!match || match.index !== 0) return
    return { type: 'inlineMath', raw: match.text, latex: match.latex }
  },
  renderer(token: Tokens.Generic) {
    // The wrapper is what the stylesheet uses to stop the `.tiptap`
    // whitespace rules from reaching inside KaTeX's layout boxes.
    return `<span class="math-inline">${renderMathHtml(latexOf(token), false)}</span>`
  }
}

const mermaidBlockExtension = {
  name: 'mermaidBlock',
  level: 'block',
  start: findMermaidFenceStart,
  tokenizer(src: string) {
    const match = parseMermaidFence(src)
    if (!match) return
    return { type: 'mermaidBlock', raw: match.raw, code: match.code }
  },
  renderer(token: Tokens.Generic) {
    // The SVG is rendered after mount (it needs the browser and the current
    // theme); the source travels in the attribute.
    return `<div class="mermaid-block" data-code="${escapeAttribute(codeOf(token))}"></div>`
  }
}

function blockMathExtension(displayMode: boolean) {
  return {
    name: 'blockMath',
    level: 'block',
    start(src: string) {
      const index = src.indexOf('\n$$')
      return index === -1 ? -1 : index + 1
    },
    tokenizer(src: string) {
      const match = parseBlockMath(src)
      if (!match) return
      return { type: 'blockMath', raw: match.raw, latex: match.latex }
    },
    renderer(token: Tokens.Generic) {
      const html = renderMathHtml(latexOf(token), displayMode)
      return displayMode
        ? `<div class="math-block">${html}</div>`
        : `<span class="math-inline">${html}</span>`
    }
  }
}

function createMarked({
  displayMode,
  diagrams,
  escapeRawHtml = false
}: {
  displayMode: boolean
  diagrams: boolean
  escapeRawHtml?: boolean
}): Marked {
  const instance = new Marked({ gfm: true })
  instance.use({
    extensions: [
      blockMathExtension(displayMode),
      ...(diagrams ? [mermaidBlockExtension] : []),
      inlineMathExtension
    ]
  })
  if (escapeRawHtml) {
    // Documents render one string per note into `v-html`; raw HTML in the source
    // stays text there instead of becoming markup.
    instance.use({
      renderer: {
        html(token: Tokens.HTML | Tokens.Tag) {
          return escapeHtml(token.text)
        }
      }
    })
  }
  return instance
}

const documentRenderer = createMarked({ displayMode: true, diagrams: true })
const previewRenderer = createMarked({ displayMode: false, diagrams: false, escapeRawHtml: true })

function parseWith(instance: Marked, content: string | null | undefined): string {
  const source = content ?? ''
  const html = instance.parse(source, { async: false }) as string
  // marked leaves whitespace-only text nodes between block tags; collapse them
  // so the output can sit inside a single element.
  return html.replace(/>\n+</g, '><')
}

/** Journal read mode: block formulas in display mode, diagrams as containers. */
export function renderMarkdownToHtml(
  content: string | null | undefined
): string {
  return parseWith(
    documentRenderer,
    content?.slice(0, JOURNAL_ENTRY_MAX_LENGTH)
  )
}

/**
 * Preview documents: every formula inline, fences left as code.
 *
 * Cached because a note list re-renders many cards at once and KaTeX is the
 * expensive part of the three lines each card shows.
 */
const previewCache = new Map<string, string>()

/**
 * A card never needs more than a few lines, so the parser refuses a larger
 * source even if a caller passes a full body by mistake. This is the last line
 * of defence behind the stored excerpt.
 */
const PREVIEW_SOURCE_LIMIT = 2000

export function renderMarkdownPreview(
  content: string | null | undefined
): string {
  const source = (content ?? '').slice(0, PREVIEW_SOURCE_LIMIT)
  const cached = previewCache.get(source)
  if (cached !== undefined) return cached
  const html = parseWith(previewRenderer, source)
  previewCache.set(source, html)
  return html
}
