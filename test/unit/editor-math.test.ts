import { describe, it, expect } from 'vite-plus/test'
import { MarkdownManager } from '@tiptap/markdown'
import StarterKit from '@tiptap/starter-kit'
import type { JSONContent } from '@tiptap/core'
import { SafeBlockMath, SafeInlineMath } from '../../app/utils/editor/extensions/Mathematics'
import { MermaidBlock } from '../../app/utils/editor/extensions/MermaidBlock'
import { mathKindFromSource, renderMathHtml, withRowBreaks } from '../../app/utils/math'

const mathManager = new MarkdownManager({
  extensions: [StarterKit, SafeInlineMath, SafeBlockMath]
})

const diagramManager = new MarkdownManager({
  extensions: [StarterKit, MermaidBlock]
})

/** Every node of `type` in document order. */
function collect(doc: JSONContent, type: string): JSONContent[] {
  const found: JSONContent[] = []
  const walk = (node: JSONContent): void => {
    if (node.type === type) found.push(node)
    node.content?.forEach(walk)
  }
  walk(doc)
  return found
}

describe('editor math syntax', () => {
  it('parses and re-serialises an inline formula', () => {
    const doc = mathManager.parse('Euler: $e^{i\\pi}$')
    const inline = collect(doc, 'inlineMath')
    expect(inline).toHaveLength(1)
    expect(inline[0]?.attrs?.latex).toBe('e^{i\\pi}')
    expect(mathManager.serialize(doc)).toContain('$e^{i\\pi}$')
  })

  it('round-trips a block formula', () => {
    const doc = mathManager.parse('$$\na+b\n$$')
    const block = collect(doc, 'blockMath')
    expect(block).toHaveLength(1)
    expect(block[0]?.attrs?.latex).toBe('a+b')

    const reparsed = mathManager.parse(mathManager.serialize(doc))
    expect(collect(reparsed, 'blockMath')[0]?.attrs?.latex).toBe('a+b')
  })

  it('does not turn currency amounts into formulas', () => {
    const doc = mathManager.parse('$100 and $200')
    expect(collect(doc, 'inlineMath')).toHaveLength(0)
  })
})

describe('formula kind from source', () => {
  it('keeps a single line inline', () => {
    expect(mathKindFromSource('E = mc^2')).toBe('inline')
  })

  it('turns a source with line breaks into a block', () => {
    expect(mathKindFromSource('a + b\nc + d')).toBe('block')
    expect(mathKindFromSource('a + b\r\nc + d')).toBe('block')
  })

  it('ignores line breaks at the edges', () => {
    expect(mathKindFromSource('\n E = mc^2 \n')).toBe('inline')
  })
})

describe('block formula row breaks', () => {
  it('turns source line breaks into left-aligned rows', () => {
    expect(withRowBreaks('a = b\nc = d')).toBe(
      '\\begin{aligned}&a = b \\\\ &c = d\\end{aligned}'
    )
  })

  it('drops empty rows and trims each one', () => {
    expect(withRowBreaks('  a \n\n  b  ')).toBe(
      '\\begin{aligned}&a \\\\ &b\\end{aligned}'
    )
  })

  it('keeps the alignment points the author wrote', () => {
    expect(withRowBreaks('x &= 1\ny &= 2')).toBe(
      '\\begin{aligned}x &= 1 \\\\ y &= 2\\end{aligned}'
    )
  })

  it('leaves a single-line source alone', () => {
    expect(withRowBreaks('E = mc^2')).toBe('E = mc^2')
  })

  it('leaves a source with its own row separators or environment alone', () => {
    expect(withRowBreaks('a \\\\ b')).toBe('a \\\\ b')
    expect(withRowBreaks('\\begin{aligned}\na &= b\n\\end{aligned}')).toBe(
      '\\begin{aligned}\na &= b\n\\end{aligned}'
    )
  })

  it('renders the rows of a multi-line block', () => {
    const html = renderMathHtml('a = b\nc = d', true)
    expect(html).toContain('aligned')
    expect(html).not.toContain('katex-error')
  })
})

describe('editor diagram syntax', () => {
  it('round-trips a mermaid fence through the node', () => {
    const doc = diagramManager.parse('```mermaid\nflowchart TD\nA-->B\n```')
    const blocks = collect(doc, 'mermaidBlock')
    expect(blocks).toHaveLength(1)
    expect(blocks[0]?.attrs?.code).toBe('flowchart TD\nA-->B')

    const reparsed = diagramManager.parse(diagramManager.serialize(doc))
    expect(collect(reparsed, 'mermaidBlock')[0]?.attrs?.code).toBe('flowchart TD\nA-->B')
  })

  it('leaves other fences as code blocks', () => {
    const doc = diagramManager.parse('```js\nconst x = 1\n```')
    expect(collect(doc, 'mermaidBlock')).toHaveLength(0)
    expect(collect(doc, 'codeBlock')).toHaveLength(1)
  })
})
