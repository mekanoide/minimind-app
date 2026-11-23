import type { Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'

/**
 * Turns the selected text into an inline formula (`$latex$`) in place.
 *
 * Returns `false` and leaves the document untouched when the selection cannot
 * become a single formula: it is empty, spans blocks (an inline node cannot
 * replace across a block boundary), already holds an inline atom (a hard break
 * or an existing formula, which the flattening below would lose) or holds no
 * text once the delimiters are removed.
 */
export function convertSelectionToMath(editor: Editor): boolean {
  const { state } = editor
  const { from, to, empty, $from, $to } = state.selection
  if (empty || !$from.sameParent($to)) return false

  let onlyText = true
  state.doc.nodesBetween(from, to, node => {
    if (node.isInline && !node.isText) onlyText = false
  })
  if (!onlyText) return false

  // `$` is the formula delimiter in the Markdown projection: one inside the
  // LaTeX would make the saved `$…$` reparse as something else.
  const latex = state.doc.textBetween(from, to, ' ', ' ').replace(/\$/g, '').trim()
  if (!latex) return false

  const node = state.schema.nodes.inlineMath?.create({ latex })
  if (!node) return false

  const tr = state.tr.replaceWith(from, to, node)
  // Leave the caret after the formula instead of on it: a node selection would
  // be replaced by the next keystroke.
  tr.setSelection(TextSelection.near(tr.doc.resolve(from + node.nodeSize), 1))
  editor.view.dispatch(tr)
  editor.commands.focus()
  return true
}
