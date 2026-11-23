import { Marked } from 'marked'
import type { Tokens } from 'marked'
import { escapeAttribute } from './escape-html'
import { findInlineMath, parseBlockMath, renderMathHtml } from './math'
import { findMermaidFenceStart, parseMermaidFence } from './mermaid-fence'

/**
 * Read-only Markdown → HTML for surfaces outside the editor (the journal).
 * Its formula and fence syntax comes from the same helpers the editor's
 * tokenizers use, so both render the same documents.
 */
const marked = new Marked({ gfm: true })

marked.use({
  extensions: [
    {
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
        return `<div class="math-block">${renderMathHtml(latexOf(token), true)}</div>`
      }
    },
    {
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
    },
    {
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
  ]
})

function latexOf(token: Tokens.Generic): string {
  return typeof token.latex === 'string' ? token.latex : ''
}

function codeOf(token: Tokens.Generic): string {
  return typeof token.code === 'string' ? token.code : ''
}

/**
 * Renders Markdown to HTML, collapsing the whitespace-only text nodes marked
 * leaves between block tags so the output can sit inside a single element.
 */
export function renderMarkdownToHtml(content: string): string {
  const html = marked.parse(content, { async: false }) as string
  return html.replace(/>\n+</g, '><')
}
