import { Extension } from '@tiptap/core'
import type { EditorState } from '@tiptap/pm/state'
import { VueWidgetRenderer } from '@tiptap/vue-3'
import TableMenuWidget from '../../../components/TableMenu.vue'
import { getTableCellInfo } from '../table-alignment'

function getActiveTable(state: EditorState): { from: number; to: number } | null {
  const { selection } = state

  if (selection.node?.type.name === 'table') {
    return { from: selection.from, to: selection.to }
  }

  const { $from } = selection
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    if ($from.node(depth).type.name === 'table') {
      return { from: $from.before(depth), to: $from.after(depth) }
    }
  }

  return null
}

export const TableMenu = Extension.create({
  name: 'tableMenu',
  addDecorations() {
    return {
      create({ editor, state }) {
        if (!editor.isEditable || !editor.appContext) return []

        const table = getActiveTable(state)
        if (!table) return []

        const cell = getTableCellInfo(state)
        return [
          VueWidgetRenderer(TableMenuWidget, {
            editor,
            pos: table.to,
            key: `table-menu-${table.from}`,
            side: 1,
            props: {
              alignment: cell?.align ?? null,
              canAlign: cell !== null
            }
          })
        ]
      },
      shouldUpdate({ tr }) {
        return tr.docChanged || tr.selectionSet
      }
    }
  }
})
