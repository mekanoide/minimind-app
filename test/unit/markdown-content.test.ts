import { describe, it, expect } from 'vite-plus/test'
import {
  renderMarkdownPreview,
  renderMarkdownToHtml
} from '../../app/utils/markdown-content'
import { JOURNAL_ENTRY_MAX_LENGTH } from '../../app/constants/journal'

describe('renderMarkdownToHtml', () => {
  it('renders an inline formula with KaTeX', () => {
    const html = renderMarkdownToHtml('Euler: $e^{i\\pi}+1=0$')
    expect(html).toContain('class="katex"')
    expect(html).not.toContain('$e^')
  })

  it('leaves currency amounts as text', () => {
    const html = renderMarkdownToHtml('Cuesta $100 y $200')
    expect(html).not.toContain('katex')
    expect(html).toContain('$100 y $200')
  })

  it('leaves a formula inside inline code untouched', () => {
    const html = renderMarkdownToHtml('Escribe `$x$` aquí')
    expect(html).not.toContain('katex')
    expect(html).toContain('<code>$x$</code>')
  })

  it('renders a block formula', () => {
    const html = renderMarkdownToHtml('$$\na^2+b^2=c^2\n$$')
    expect(html).toContain('class="math-block"')
    expect(html).toContain('katex-display')
  })

  it('renders a mermaid fence as a hydrated container', () => {
    const html = renderMarkdownToHtml('```mermaid\nflowchart TD\n  A-->B\n```')
    expect(html).toContain('class="mermaid-block"')
    expect(html).toContain('data-code=')
    expect(html).not.toContain('language-mermaid')
  })

  it('treats missing content as empty', () => {
    expect(renderMarkdownToHtml(undefined)).toBe('')
    expect(renderMarkdownToHtml(null)).toBe('')
  })

  it('keeps other fenced code blocks highlighted', () => {
    const html = renderMarkdownToHtml('```js\nconst x = 1\n```')
    expect(html).toContain('<code class="language-js">')
    expect(html).not.toContain('mermaid-block')
  })

  it('never renders more than the journal content limit', () => {
    const tail = 'TAIL-AFTER-THE-LIMIT'
    const html = renderMarkdownToHtml(
      `${'a'.repeat(JOURNAL_ENTRY_MAX_LENGTH)}${tail}`
    )
    expect(html).toContain('a'.repeat(JOURNAL_ENTRY_MAX_LENGTH))
    expect(html).not.toContain(tail)
  })
})

describe('renderMarkdownPreview', () => {
  it('renders an inline formula like the note body does', () => {
    const html = renderMarkdownPreview('Euler: $e^{i\\pi}$')
    expect(html).toContain('<span class="math-inline">')
    expect(html).toContain('class="katex"')
    expect(html).not.toContain('$e^')
  })

  it('keeps a block formula on the card line instead of centring it', () => {
    const html = renderMarkdownPreview('$$\n\\frac{a}{b}\n$$')
    expect(html).toContain('class="katex"')
    expect(html).not.toContain('math-block')
    expect(html).not.toContain('katex-display')
  })

  it('leaves a mermaid fence as code: the card has no room for a diagram', () => {
    const html = renderMarkdownPreview('```mermaid\nflowchart TD\n  A-->B\n```')
    expect(html).not.toContain('mermaid-block')
    expect(html).toContain('language-mermaid')
  })

  it('caches by source text', () => {
    expect(renderMarkdownPreview('$x$')).toBe(renderMarkdownPreview('$x$'))
  })

  it('keeps raw HTML as text', () => {
    const html = renderMarkdownPreview('texto <span>hola</span>')
    expect(html).toContain('&lt;span&gt;')
    expect(html).not.toContain('<span>')
  })

  it('treats missing content as an empty preview', () => {
    expect(renderMarkdownPreview(undefined)).toBe('')
    expect(renderMarkdownPreview(null)).toBe('')
  })
})
