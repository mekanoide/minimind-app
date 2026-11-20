import type { Editor } from '@tiptap/core'
import type { Node as PmNode } from '@tiptap/pm/model'
import type { EditorState } from '@tiptap/pm/state'

export type TableAlign = 'left' | 'center' | 'right'

export interface TableCellInfo {
  table: PmNode
  tableFrom: number
  cellDepth: number
  cellIndex: number
  align: TableAlign | null
}

function normalizeAlign(value: unknown): TableAlign | null {
  return value === 'left' || value === 'center' || value === 'right' ? value : null
}

export function getTableCellInfo(state: EditorState): TableCellInfo | null {
  const { $from } = state.selection

  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const node = $from.node(depth)
    if (node.type.name !== 'tableCell' && node.type.name !== 'tableHeader') continue

    let tableDepth = depth - 1
    while (tableDepth > 0 && $from.node(tableDepth).type.name !== 'table') {
      tableDepth -= 1
    }
    if (tableDepth === 0) return null

    return {
      table: $from.node(tableDepth),
      tableFrom: $from.before(tableDepth),
      cellDepth: depth,
      // The index into the cell's parent (the row), not into the cell content.
      cellIndex: $from.index(depth - 1),
      align: normalizeAlign(node.attrs.align)
    }
  }

  return null
}

export function setColumnAlignment(editor: Editor, align: TableAlign): void {
  const { state } = editor
  const cell = getTableCellInfo(state)
  if (!cell) return

  const currentRow = state.selection.$from.node(cell.cellDepth - 1)
  let targetColumn = 0
  for (let index = 0; index < cell.cellIndex; index += 1) {
    targetColumn += Number(currentRow.child(index).attrs.colspan ?? 1)
  }

  const tr = state.tr
  cell.table.forEach((row, rowOffset) => {
    let column = 0
    row.forEach((rowCell, cellOffset) => {
      if (column === targetColumn) {
        const pos = cell.tableFrom + 1 + rowOffset + 1 + cellOffset
        tr.setNodeMarkup(pos, undefined, { ...rowCell.attrs, align })
      }
      column += Number(rowCell.attrs.colspan ?? 1)
    })
  })

  editor.view.dispatch(tr)
  editor.view.focus()
}
