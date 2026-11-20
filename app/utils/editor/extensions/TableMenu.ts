import { Extension } from '@tiptap/core'
import type { Editor } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import type { EditorState } from '@tiptap/pm/state'
import type { Node as PmNode } from '@tiptap/pm/model'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

export interface TableMenuLabels {
  menu: string
  addRow: string
  addColumn: string
  alignLeft: string
  alignCenter: string
  alignRight: string
  deleteRow: string
  deleteColumn: string
  deleteTable: string
}

export interface TableMenuOptions {
  labels: TableMenuLabels
}

type TableAlign = 'left' | 'center' | 'right'

const ICONS = {
  rowPlus:
    '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Zm5 11h6m-3-3v6"/>',
  columnPlus:
    '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Zm10 6h6m-3-3v6"/>',
  alignLeft:
    '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2Zm0 10a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2ZM4 3v18"/>',
  alignCenter:
    '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Zm2 10a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2Zm6-13v18"/>',
  alignRight:
    '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Zm4 10a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2ZM20 3v18"/>',
  rowMinus:
    '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Zm5 11h6"/>',
  columnMinus:
    '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Zm10 6h6"/>',
  tableMinus:
    '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4h6a2 2 0 0 1 2 2v3M9 20H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h6M4 9h16M4 15h5m3-11v5m1 7h8"/>'
} as const

type IconName = keyof typeof ICONS

interface CellInfo {
  table: PmNode
  tableFrom: number
  cellDepth: number
  cellIndex: number
  align: TableAlign | null
}

function normalizeAlign(value: unknown): TableAlign | null {
  return value === 'left' || value === 'center' || value === 'right' ? value : null
}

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

function getCellInfo(state: EditorState): CellInfo | null {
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
      cellIndex: $from.index(depth),
      align: normalizeAlign(node.attrs.align)
    }
  }

  return null
}

function setColumnAlignment(editor: Editor, align: TableAlign): void {
  const { state } = editor
  const cell = getCellInfo(state)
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

function createAction(
  editor: Editor,
  label: string,
  icon: IconName,
  command: () => void
): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'table-menu__button'
  button.setAttribute('aria-label', label)
  button.title = label
  button.innerHTML = `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">${ICONS[icon]}</svg>`
  button.addEventListener('mousedown', (event) => event.preventDefault())
  button.addEventListener('click', (event) => {
    event.preventDefault()
    command()
  })
  return button
}

function createAlignmentAction(
  editor: Editor,
  label: string,
  icon: IconName,
  align: TableAlign,
  active: boolean
): HTMLButtonElement {
  const button = createAction(editor, label, icon, () => setColumnAlignment(editor, align))
  button.setAttribute('aria-pressed', String(active))
  return button
}

function createSeparator(): HTMLSpanElement {
  const separator = document.createElement('span')
  separator.className = 'table-menu__separator'
  separator.setAttribute('role', 'separator')
  separator.setAttribute('aria-orientation', 'vertical')
  return separator
}

function createMenu(
  editor: Editor,
  labels: TableMenuLabels,
  alignment: TableAlign | null,
  canAlign: boolean
): HTMLElement {
  const menu = document.createElement('div')
  menu.className = 'table-menu'
  menu.contentEditable = 'false'
  menu.setAttribute('role', 'toolbar')
  menu.setAttribute('aria-label', labels.menu)

  menu.append(
    createAction(editor, labels.addRow, 'rowPlus', () =>
      editor.chain().focus().addRowAfter().run()
    ),
    createAction(editor, labels.addColumn, 'columnPlus', () =>
      editor.chain().focus().addColumnAfter().run()
    )
  )

  if (canAlign) {
    menu.append(
      createSeparator(),
      createAlignmentAction(editor, labels.alignLeft, 'alignLeft', 'left', alignment === 'left'),
      createAlignmentAction(
        editor,
        labels.alignCenter,
        'alignCenter',
        'center',
        alignment === 'center'
      ),
      createAlignmentAction(editor, labels.alignRight, 'alignRight', 'right', alignment === 'right')
    )
  }

  menu.append(
    createSeparator(),
    createAction(editor, labels.deleteRow, 'rowMinus', () =>
      editor.chain().focus().deleteRow().run()
    ),
    createAction(editor, labels.deleteColumn, 'columnMinus', () =>
      editor.chain().focus().deleteColumn().run()
    ),
    createAction(editor, labels.deleteTable, 'tableMinus', () =>
      editor.chain().focus().deleteTable().run()
    )
  )

  return menu
}

export const TableMenu = Extension.create<TableMenuOptions>({
  name: 'tableMenu',
  addOptions() {
    return {
      labels: {
        menu: 'Table actions',
        addRow: 'Add row below',
        addColumn: 'Add column right',
        alignLeft: 'Align left',
        alignCenter: 'Align center',
        alignRight: 'Align right',
        deleteRow: 'Delete row',
        deleteColumn: 'Delete column',
        deleteTable: 'Delete table'
      }
    }
  },
  addProseMirrorPlugins() {
    const editor = this.editor
    const labels = this.options.labels

    return [
      new Plugin({
        key: new PluginKey('tableMenu'),
        props: {
          decorations(state) {
            if (!editor.isEditable) return null

            const table = getActiveTable(state)
            if (!table) return null

            const cell = getCellInfo(state)
            const alignment = cell?.align ?? null
            const widget = Decoration.widget(
              table.to,
              () => createMenu(editor, labels, alignment, cell !== null),
              {
                key: `table-menu-${table.from}-${cell ? 'cell' : 'table'}-${alignment ?? 'none'}`,
                side: 1
              }
            )

            return DecorationSet.create(state.doc, [widget])
          }
        }
      })
    ]
  }
})
