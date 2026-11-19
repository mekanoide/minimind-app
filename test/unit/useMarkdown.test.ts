import { describe, it, expect } from 'vite-plus/test'
import { useMarkdown } from '../../app/composables/useMarkdown'

describe('useMarkdown', () => {
  it('returns empty string for empty input', () => {
    expect(useMarkdown('')).toBe('')
  })

  it('returns empty string for whitespace-only input', () => {
    expect(useMarkdown('   ')).toBe('')
  })

  it('renders a paragraph', () => {
    const result = useMarkdown('Hello world')
    expect(result).toContain('<p>')
    expect(result).toContain('Hello world')
  })

  it('renders bold text', () => {
    const result = useMarkdown('**bold**')
    expect(result).toContain('<strong>')
    expect(result).toContain('bold')
  })

  it('renders italic text', () => {
    const result = useMarkdown('*italic*')
    expect(result).toContain('<em>')
    expect(result).toContain('italic')
  })

  it('renders a heading', () => {
    const result = useMarkdown('# Heading')
    expect(result).toContain('<h1>')
    expect(result).toContain('Heading')
  })

  it('renders a link', () => {
    const result = useMarkdown('[text](https://example.com)')
    expect(result).toContain('<a')
    expect(result).toContain('href="https://example.com"')
  })

  it('renders an unordered list', () => {
    const result = useMarkdown('- item 1\n- item 2')
    expect(result).toContain('<ul>')
    expect(result).toContain('<li>')
  })

  it('renders a code block', () => {
    const result = useMarkdown('`inline code`')
    expect(result).toContain('<code>')
  })

  it('renders a table', () => {
    const result = useMarkdown('| a | b |\n| --- | --- |\n| 1 | 2 |')
    expect(result).toContain('<table>')
    expect(result).toContain('<th>a</th>')
    expect(result).toContain('<td>1</td>')
  })
})
