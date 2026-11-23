import { describe, it, expect } from 'vite-plus/test'
import { renderMarkdownToHtml } from '../../app/utils/markdown-content'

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

  it('keeps other fenced code blocks highlighted', () => {
    const html = renderMarkdownToHtml('```js\nconst x = 1\n```')
    expect(html).toContain('<code class="language-js">')
    expect(html).not.toContain('mermaid-block')
  })
})
