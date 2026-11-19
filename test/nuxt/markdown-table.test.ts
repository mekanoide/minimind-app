import { describe, expect, it } from 'vite-plus/test'
import { Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { Markdown } from '@tiptap/markdown'
import { TableKit } from '@tiptap/extension-table'
import { MarkdownTableInput } from '../../app/utils/editor/extensions/MarkdownTableInput'

const extensions = [StarterKit, Markdown, TableKit, MarkdownTableInput]

function alignments(editor: Editor): Array<string | undefined> {
  const table = editor.getJSON().content?.find((node) => node.type === 'table')
  return (table?.content?.[0]?.content ?? []).map((cell) => cell.attrs?.align)
}

describe('Markdown tables', () => {
  it('parses GFM tables and alignment', () => {
    const editor = new Editor({
      extensions,
      content: '| Left | Center | Right |\n| :--- | :---: | ---: |\n| a | b | c |',
      contentType: 'markdown'
    })

    expect(alignments(editor)).toEqual(['left', 'center', 'right'])

    editor.destroy()
  })

  it('serializes a table back to GFM', () => {
    const editor = new Editor({
      extensions,
      content: '| Left | Center | Right |\n| :--- | :---: | ---: |\n| a | b | c |',
      contentType: 'markdown'
    })

    const markdown = editor.getMarkdown()
    expect(markdown).toMatch(/\|.*\|/)
    expect(markdown).toMatch(/\|[\s:|-]+\|/)

    editor.commands.setContent(markdown, { contentType: 'markdown' })
    expect(alignments(editor)).toEqual(['left', 'center', 'right'])

    editor.destroy()
  })

  it('converts typed header and separator rows on Enter', () => {
    const editor = new Editor({
      extensions,
      content: {
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: '| a | b |' }] },
          { type: 'paragraph', content: [{ type: 'text', text: '| --- | --- |' }] }
        ]
      }
    })

    editor.commands.setTextSelection(editor.state.doc.content.size - 1)
    editor.view.dom.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    )

    const first = editor.getJSON().content?.[0]
    expect(first?.type).toBe('table')
    const header = first?.content?.[0]
    expect(header?.content?.map((cell) => cell.content?.[0]?.content?.[0]?.text)).toEqual([
      'a',
      'b'
    ])

    editor.destroy()
  })

  it('registers insertTable', () => {
    const editor = new Editor({ extensions, content: '' })

    const inserted = editor.commands.insertTable({ rows: 3, cols: 3, withHeaderRow: true })
    expect(inserted).toBe(true)

    const table = editor.getJSON().content?.find((node) => node.type === 'table')
    expect(table?.content).toHaveLength(3)
    expect(table?.content?.[0]?.content).toHaveLength(3)

    editor.destroy()
  })

  it('leaves Enter alone when the previous line is not a header', () => {
    const editor = new Editor({
      extensions,
      content: {
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'plain' }] },
          { type: 'paragraph', content: [{ type: 'text', text: '| --- | --- |' }] }
        ]
      }
    })

    editor.commands.setTextSelection(editor.state.doc.content.size - 1)
    editor.view.dom.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    )

    const doc = editor.getJSON()
    expect(doc.content?.[0]?.type).toBe('paragraph')
    expect(doc.content?.some((node) => node.type === 'table')).toBe(false)

    editor.destroy()
  })
})
