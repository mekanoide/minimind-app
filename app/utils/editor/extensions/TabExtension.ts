import { Extension } from '@tiptap/core'

export const TabExtension = Extension.create({
  name: 'tabExtension',

  addKeyboardShortcuts() {
    return {
      Tab: () => {
        if (this.editor.can().sinkListItem('listItem')) {
          return this.editor.chain().focus().sinkListItem('listItem').run()
        }
        return true
      },
      'Shift-Tab': () => {
        if (this.editor.can().liftListItem('listItem')) {
          return this.editor.chain().focus().liftListItem('listItem').run()
        }
        return true
      }
    }
  }
})
