import { Extension } from '@tiptap/core'
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import type { Node as PmNode, Schema } from '@tiptap/pm/model'
import type { MarkdownManager } from '@tiptap/markdown'

const TABLE_SEPARATOR = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*\|?\s*$/

function isTableSeparator(line: string): boolean {
  return line.includes('|') && TABLE_SEPARATOR.test(line)
}

function parseTable(
  manager: MarkdownManager,
  schema: Schema,
  header: string,
  separator: string
): PmNode | null {
  try {
    const json = manager.parse(`${header}\n${separator}\n`)
    const table = json.content?.find((node) => node.type === 'table')
    return table ? schema.nodeFromJSON(table) : null
  } catch {
    return null
  }
}

export const MarkdownTableInput = Extension.create({
  name: 'markdownTableInput',
  // Runs before the core Enter keymap, which would otherwise split the
  // separator paragraph instead of converting the pair.
  priority: 1000,
  addProseMirrorPlugins() {
    const editor = this.editor

    return [
      new Plugin({
        key: new PluginKey('markdownTableInput'),
        props: {
          handleKeyDown(view, event) {
            if (!editor.isEditable) return false
            if (event.isComposing) return false
            if (event.key !== 'Enter') return false
            if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return false

            const { state } = view
            const { selection } = state
            if (!selection.empty) return false

            const { $from } = selection
            if ($from.depth !== 1) return false
            if ($from.parent.type.name !== 'paragraph') return false
            if ($from.parentOffset !== $from.parent.content.size) return false

            const separator = $from.parent.textContent
            if (!isTableSeparator(separator)) return false

            const index = $from.index(0)
            if (index === 0) return false

            const header = $from.node(0).child(index - 1)
            if (header.type.name !== 'paragraph' || !header.textContent.includes('|')) return false

            const manager = editor.markdown
            if (!manager) return false

            const table = parseTable(manager, state.schema, header.textContent, separator)
            if (!table) return false

            const from = $from.before(1) - header.nodeSize
            const to = $from.after(1)
            const tr = state.tr.replaceWith(from, to, table)
            tr.setSelection(TextSelection.near(tr.doc.resolve(from + 1)))
            view.dispatch(tr.scrollIntoView())
            return true
          }
        }
      })
    ]
  }
})
