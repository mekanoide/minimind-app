import { Extension } from '@tiptap/core'
import type { Editor } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import type { EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

export interface TableMenuLabels {
  menu: string
  addRow: string
  addColumn: string
  deleteRow: string
  deleteColumn: string
  deleteTable: string
}

export interface TableMenuOptions {
  labels: TableMenuLabels
}

const ICONS = {
  rowPlus:
    '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Zm5 11h6m-3-3v6"/>',
  columnPlus:
    '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Zm10 6h6m-3-3v6"/>',
  rowMinus:
    '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Zm5 11h6"/>',
  columnMinus:
    '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Zm10 6h6"/>',
  tableMinus:
    '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4h6a2 2 0 0 1 2 2v3M9 20H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h6M4 9h16M4 15h5m3-11v5m1 7h8"/>'
} as const

type IconName = keyof typeof ICONS

function iconMarkup(name: IconName): string {
  return `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">${ICONS[name]}</svg>`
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
  button.innerHTML = iconMarkup(icon)
  button.addEventListener('mousedown', (event) => event.preventDefault())
  button.addEventListener('click', (event) => {
    event.preventDefault()
    command()
  })
  return button
}

function createMenu(editor: Editor, labels: TableMenuLabels): HTMLElement {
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

  const separator = document.createElement('span')
  separator.className = 'table-menu__separator'
  separator.setAttribute('role', 'separator')
  separator.setAttribute('aria-orientation', 'vertical')
  menu.append(separator)

  menu.append(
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

            const widget = Decoration.widget(
              table.to,
              () => createMenu(editor, labels),
              { key: `table-menu-${table.from}`, side: 1 }
            )

            return DecorationSet.create(state.doc, [widget])
          }
        }
      })
    ]
  }
})
