import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import {
  registerEditorView,
  unregisterEditorView
} from '../table-menu-registry'

export const TableMenu = Extension.create({
  name: 'tableMenu',
  addProseMirrorPlugins() {
    const editor = this.editor

    return [
      new Plugin({
        key: new PluginKey('tableMenuRegistry'),
        view(view) {
          registerEditorView(view, editor)

          return {
            destroy() {
              unregisterEditorView(view)
            }
          }
        }
      })
    ]
  }
})
