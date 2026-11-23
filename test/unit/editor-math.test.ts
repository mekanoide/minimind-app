import { describe, it, expect } from 'vite-plus/test'
import { MarkdownManager } from '@tiptap/markdown'
import StarterKit from '@tiptap/starter-kit'
import type { JSONContent } from '@tiptap/core'
import { SafeBlockMath, SafeInlineMath } from '../../app/utils/editor/extensions/Mathematics'
import { MermaidBlock } from '../../app/utils/editor/extensions/MermaidBlock'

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
