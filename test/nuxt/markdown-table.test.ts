import { describe, expect, it } from 'vite-plus/test'
import { Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import StarterKit from '@tiptap/starter-kit'
import { Markdown } from '@tiptap/markdown'
import { TableKit } from '@tiptap/extension-table'
import Typography from '@tiptap/extension-typography'
import { MarkdownTableInput } from '../../app/utils/editor/extensions/MarkdownTableInput'
import { TypographyEmDash } from '../../app/utils/editor/extensions/TypographyEmDash'
import { setColumnAlignment } from '../../app/utils/editor/table-alignment'

const extensions = [
  StarterKit,
  Markdown,
  TableKit,
  Typography.configure({ emDash: false }),
  MarkdownTableInput,
  TypographyEmDash
]

/** Simulate DOM typing so input rules run as they do in the editor. */
function typeText(editor: Editor, text: string): void {
  for (const char of text) {
    const { from, to } = editor.state.selection
    const handled = editor.view.someProp('handleTextInput', (handle) =>
      handle(editor.view, from, to, char)
    )
    if (!handled) editor.view.dispatch(editor.state.tr.insertText(char, from, to))
  }
}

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

  it('aligns only the selected column', () => {
    const editor = new Editor({
      extensions,
      content: '| a | b |\n| --- | --- |\n| 1 | 2 |',
      contentType: 'markdown'
    })

    const table = editor.state.doc.firstChild!
    const firstRow = table.firstChild!
    const secondCellPos = 2 + firstRow.child(0).nodeSize
    editor.view.dispatch(
      editor.state.tr.setSelection(
        TextSelection.near(editor.state.doc.resolve(secondCellPos + 1))
      )
    )

    setColumnAlignment(editor, 'right')

    const updated = editor.state.doc.firstChild!
    const columnAlignments = (column: number) =>
      Array.from({ length: updated.childCount }, (_, row) =>
        updated.child(row).child(column).attrs.align
      )

    expect(columnAlignments(0)).toEqual([null, null])
    expect(columnAlignments(1)).toEqual(['right', 'right'])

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

  it('keeps a typed separator row intact and converts it to a table on Enter', () => {
    const editor = new Editor({
      extensions,
      content: {
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: '| a | b |' }] },
          { type: 'paragraph' }
        ]
      }
    })

    editor.commands.setTextSelection(editor.state.doc.content.size - 1)
    typeText(editor, '| --- | --- |')
    expect(editor.state.doc.child(1).textContent).toBe('| --- | --- |')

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

  it('still converts a double hyphen to an em dash outside a separator row', () => {
    const editor = new Editor({ extensions, content: '' })

    typeText(editor, 'a -- b')
    expect(editor.getText()).toBe('a — b')

    editor.destroy()
  })

  it('converts an em dash on a non-separator line below a pipe-bearing header', () => {
    const editor = new Editor({
      extensions,
      content: {
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: '| a | b |' }] },
          { type: 'paragraph' }
        ]
      }
    })

    editor.commands.setTextSelection(editor.state.doc.content.size - 1)
    typeText(editor, 'not a table -- yet')
    expect(editor.state.doc.child(1).textContent).toBe('not a table — yet')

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
