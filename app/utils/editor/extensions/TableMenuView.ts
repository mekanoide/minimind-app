import { TableView } from '@tiptap/extension-table'
import { VueRenderer } from '@tiptap/vue-3'
import type { Editor } from '@tiptap/core'
import type { Node as PmNode } from '@tiptap/pm/model'
import type { EditorState } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import TableMenu from '../../../components/TableMenu.vue'
import { getTableCellInfo } from '../table-alignment'
import { getEditorForView } from '../table-menu-registry'

function isActiveTable(state: EditorState, table: PmNode): boolean {
  if (state.selection.node?.type.name === 'table') {
    return state.selection.node === table
  }

  const { $from } = state.selection
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const node = $from.node(depth)
    if (node.type.name === 'table') return node === table
  }

  return false
}

export class TableMenuView extends TableView {
  private readonly menuSlot: HTMLDivElement
  private renderer: VueRenderer | null = null
  private editor: Editor | null = null
  private setupTimer: number | null = null
  private destroyed = false

  constructor(
    node: PmNode,
    cellMinWidth: number,
    view: EditorView,
    HTMLAttributes: Record<string, any> = {}
  ) {
    super(node, cellMinWidth, view, HTMLAttributes)

    this.menuSlot = document.createElement('div')
    this.menuSlot.className = 'table-menu-slot'
    this.menuSlot.contentEditable = 'false'
    this.menuSlot.style.display = 'none'
    this.dom.append(this.menuSlot)

    this.setup(view)
  }

  private setup(view: EditorView, attempt = 0): void {
    if (this.destroyed) return

    const editor = getEditorForView(view)
    if (editor?.appContext) {
      this.attach(editor)
      return
    }

    if (attempt >= 40) return
    this.setupTimer = window.setTimeout(() => this.setup(view, attempt + 1), 25)
  }

  private attach(editor: Editor): void {
    if (this.renderer || this.destroyed) return

    this.editor = editor
    this.renderer = new VueRenderer(TableMenu, {
      editor,
      props: {
        editor,
        alignment: null,
        canAlign: false
      }
    })
    if (this.renderer.element) this.menuSlot.append(this.renderer.element)

    editor.on('selectionUpdate', this.updateMenu)
    editor.on('transaction', this.updateMenu)
    this.updateMenu()
  }

  private updateMenu = (): void => {
    if (!this.editor || !this.renderer) return

    const state = this.editor.state
    const active = this.editor.isEditable && isActiveTable(state, this.node)
    this.menuSlot.style.display = active ? '' : 'none'
    if (!active) return

    const cell = getTableCellInfo(state)
    this.renderer.updateProps({
      alignment: cell?.align ?? null,
      canAlign: cell !== null
    })
  }

  update(node: PmNode): boolean {
    const updated = super.update(node)
    this.updateMenu()
    return updated
  }

  stopEvent(event: Event): boolean {
    return event.target instanceof Node && this.menuSlot.contains(event.target)
  }

  destroy(): void {
    this.destroyed = true
    clearTimeout(this.setupTimer ?? undefined)
    this.setupTimer = null

    this.editor?.off('selectionUpdate', this.updateMenu)
    this.editor?.off('transaction', this.updateMenu)
    this.renderer?.destroy()
    this.renderer = null
    this.editor = null
  }
}
