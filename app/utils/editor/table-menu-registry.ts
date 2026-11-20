import type { Editor } from '@tiptap/core'
import type { EditorView } from '@tiptap/pm/view'

const editors = new WeakMap<EditorView, Editor>()

export function registerEditorView(view: EditorView, editor: Editor): void {
  editors.set(view, editor)
}

export function unregisterEditorView(view: EditorView): void {
  editors.delete(view)
}

export function getEditorForView(view: EditorView): Editor | undefined {
  return editors.get(view)
}
