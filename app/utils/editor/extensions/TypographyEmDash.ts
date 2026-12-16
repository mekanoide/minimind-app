import { Extension, InputRule } from '@tiptap/core'
import type { EditorState } from '@tiptap/pm/state'

/**
 * The em-dash input rule from `@tiptap/extension-typography` turns the `--` of
 * a typed GFM separator row into `—`, so `MarkdownTableInput` never sees
 * `| --- | --- |` on Enter. Keep the replacement everywhere except on a line
 * that is being typed as a separator below a pipe-bearing header paragraph.
 */
const SEPARATOR_PREFIX = /^[\s|:-]*$/

function isTypingTableSeparator(state: EditorState): boolean {
  const { $from } = state.selection
  if ($from.depth !== 1 || $from.parent.type.name !== 'paragraph') return false

  const index = $from.index(0)
  if (index === 0) return false

  const previous = state.doc.child(index - 1)
  if (previous.type.name !== 'paragraph' || !previous.textContent.includes('|')) return false

  const line = $from.parent.textContent.slice(0, $from.parentOffset)
  return line.includes('-') && SEPARATOR_PREFIX.test(line)
}

export const TypographyEmDash = Extension.create({
  name: 'typographyEmDash',
  addInputRules() {
    return [
      new InputRule({
        find: /--$/,
        handler: ({ state, range }) => {
          if (isTypingTableSeparator(state)) return null
          state.tr.insertText('—', range.from, range.to)
        }
      })
    ]
  }
})
