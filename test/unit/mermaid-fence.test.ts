import { describe, expect, it } from 'vite-plus/test'
import { normalizeMermaidSource } from '../../app/utils/mermaid-fence'

describe('normalizeMermaidSource', () => {
  it('leaves plain diagram source untouched', () => {
    expect(normalizeMermaidSource('flowchart TD\n  A-->B')).toBe('flowchart TD\n  A-->B')
  })

  it('strips a whole pasted fence', () => {
    expect(
      normalizeMermaidSource('```mermaid\nflowchart TD\n  A-->B\n```')
    ).toBe('flowchart TD\n  A-->B')
  })

  it('strips a longer fence and the surrounding blank lines', () => {
    expect(
      normalizeMermaidSource('\n````mermaid\nflowchart TD\n  A-->B\n````\n')
    ).toBe('flowchart TD\n  A-->B')
  })

  it('strips an opening fence that has no closing one', () => {
    expect(normalizeMermaidSource('```mermaid\nflowchart TD\n  A-->B')).toBe(
      'flowchart TD\n  A-->B'
    )
  })

  it('normalises CRLF before looking for the fence', () => {
    expect(
      normalizeMermaidSource('```mermaid\r\nflowchart TD\r\n  A-->B\r\n```')
    ).toBe('flowchart TD\n  A-->B')
  })

  it('does not treat a backtick line inside the source as a fence', () => {
    const source = 'flowchart TD\n  A["```"] --> B'
    expect(normalizeMermaidSource(source)).toBe(source)
  })
})
