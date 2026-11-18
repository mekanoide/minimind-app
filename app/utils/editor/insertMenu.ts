import type { Editor } from '@tiptap/core'
import type { EditorState } from '@tiptap/pm/state'

/** The only part of the editor view the gate reads. */
interface FocusableView {
  hasFocus: () => boolean
}

/**
 * The per-line menu belongs to the focused, empty top-level line it is about to
 * turn into a block. Same predicate as Tiptap's default `shouldShow`, except it
 * does not require `childCount === 0`: a Markdown round-trip leaves an empty
 * text node in a fresh line, and the default check would hide the menu exactly
 * where it is needed.
 */
export function shouldShowInsertMenu({
  editor,
  view,
  state
}: {
  editor: Pick<Editor, 'isEditable'>
  view: FocusableView
  state: EditorState
}): boolean {
  if (!editor.isEditable || !view.hasFocus()) return false
  const { $anchor, empty } = state.selection
  const line = $anchor.parent
  return (
    empty &&
    $anchor.depth === 1 &&
    line.isTextblock &&
    !line.type.spec.code &&
    !line.textContent
  )
}
