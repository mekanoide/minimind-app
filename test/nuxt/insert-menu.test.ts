import { describe, expect, it } from 'vite-plus/test'
import { Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { Markdown } from '@tiptap/markdown'
import { shouldShowInsertMenu } from '../../app/utils/editor/insertMenu'

const focusedView = { hasFocus: () => true }
const blurredView = { hasFocus: () => false }

function makeEditor(markdown: string, editable = true) {
  return new Editor({
    extensions: [StarterKit, Markdown],
    content: markdown,
    contentType: 'markdown',
    editable
  })
}

/** Gate as the floating menu asks it: editor, view and current state. */
function gate(editor: Editor, view = focusedView) {
  return shouldShowInsertMenu({ editor, view, state: editor.state })
}

describe('shouldShowInsertMenu', () => {
  it('shows on a focused empty line', () => {
    const editor = makeEditor('')
    expect(gate(editor)).toBe(true)
    editor.destroy()
  })

  it('shows on an empty-looking line that still holds an inline node', () => {
    // A soft break (paste, or a Markdown round-trip) leaves the line without
    // text but not childless, so a `childCount === 0` check would hide the menu
    // exactly where it is needed.
    const editor = makeEditor('')
    editor.commands.setContent({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'hardBreak' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'algo' }] }
      ]
    })
    editor.commands.setTextSelection(1)

    const line = editor.state.selection.$anchor.parent
    expect(line.textContent).toBe('')
    expect(line.childCount).toBe(1)
    expect(gate(editor)).toBe(true)

    editor.destroy()
  })

  it('hides on a line with text', () => {
    const editor = makeEditor('algo')
    expect(gate(editor)).toBe(false)
    editor.destroy()
  })

  it('hides when the editor does not have the focus', () => {
    const editor = makeEditor('')
    expect(gate(editor, blurredView)).toBe(false)
    editor.destroy()
  })

  it('hides in a read-only editor', () => {
    const editor = makeEditor('', false)
    expect(gate(editor)).toBe(false)
    editor.destroy()
  })

  it('hides inside a code block, where blocks cannot be inserted', () => {
    const editor = makeEditor('```\n```')
    editor.commands.setTextSelection(2)
    expect(gate(editor)).toBe(false)
    editor.destroy()
  })

  it('hides inside a list item instead of offering a nested block', () => {
    const editor = makeEditor('- \n\n')
    editor.commands.setTextSelection(3)
    expect(gate(editor)).toBe(false)
    editor.destroy()
  })
})
