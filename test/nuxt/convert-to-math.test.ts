import { describe, it, expect } from 'vite-plus/test'
import { Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { SafeInlineMath } from '../../app/utils/editor/extensions/Mathematics'
import { convertSelectionToMath } from '../../app/utils/editor/convertToMath'

function makeEditor(content: string): Editor {
  return new Editor({ extensions: [StarterKit, SafeInlineMath], content })
}

describe('convertSelectionToMath', () => {
  it('replaces the selected text with an inline formula', () => {
    const editor = makeEditor('<p>a^2+b^2=c^2</p>')
    editor.commands.setTextSelection({ from: 1, to: 13 })

    expect(convertSelectionToMath(editor)).toBe(true)

    const math = editor.state.doc.firstChild?.firstChild
    expect(math?.type.name).toBe('inlineMath')
    expect(math?.attrs.latex).toBe('a^2+b^2=c^2')
    // The formula replaced the whole run of text, not part of it.
    expect(editor.state.doc.firstChild?.childCount).toBe(1)

    editor.destroy()
  })

  it('drops the dollar signs that would break the saved delimiters', () => {
    const editor = makeEditor('<p>cuesta 5$</p>')
    editor.commands.setTextSelection({ from: 1, to: 10 })

    expect(convertSelectionToMath(editor)).toBe(true)
    expect(editor.state.doc.firstChild?.firstChild?.attrs.latex).toBe('cuesta 5')

    editor.destroy()
  })

  it('leaves an empty selection alone', () => {
    const editor = makeEditor('<p>texto</p>')
    editor.commands.setTextSelection(3)

    expect(convertSelectionToMath(editor)).toBe(false)
    expect(editor.state.doc.textContent).toBe('texto')

    editor.destroy()
  })

  it('leaves a selection that spans paragraphs alone', () => {
    const editor = makeEditor('<p>uno</p><p>dos</p>')
    editor.commands.setTextSelection({ from: 1, to: 9 })

    expect(convertSelectionToMath(editor)).toBe(false)
    expect(editor.state.doc.childCount).toBe(2)

    editor.destroy()
  })
})
