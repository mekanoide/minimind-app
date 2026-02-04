// extensions/Reference.ts
import { Node, mergeAttributes } from '@tiptap/core'
import { VueNodeViewRenderer } from '@tiptap/vue-3'
import ReferenceComponent from './ReferenceComponent.vue'

export interface ReferenceOptions {
  HTMLAttributes: Record<string, unknown>
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    reference: {
      /**
       * Insert a reference
       */
      setReference: (options: { id: string; name: string }) => ReturnType
    }
  }
}

export const Reference = Node.create<ReferenceOptions>({
  name: 'reference',

  // Configuración del nodo
  group: 'inline',
  inline: true,
  atom: true, // Importante: no se puede editar el contenido interno
  selectable: true,
  draggable: false,

  addOptions() {
    return {
      HTMLAttributes: {}
    }
  },

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-id'),
        renderHTML: (attributes) => {
          if (!attributes.id) {
            return {}
          }
          return {
            'data-id': attributes.id
          }
        }
      },
      name: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-name'),
        renderHTML: (attributes) => {
          if (!attributes.name) {
            return {}
          }
          return {
            'data-name': attributes.name
          }
        }
      }
    }
  },

  parseHTML() {
    return [
      {
        tag: 'span[data-type="reference"]'
      }
    ]
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        'data-type': 'reference'
      }),
      `@${node.attrs.name}` // Fallback para cuando no hay Vue component
    ]
  },

  renderText({ node }) {
    return `@${node.attrs.name}`
  },

  addNodeView() {
    return VueNodeViewRenderer(ReferenceComponent)
  },

  addCommands() {
    return {
      setReference:
        (options) =>
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs: options
          })
        }
    }
  },

  addKeyboardShortcuts() {
    return {
      // Backspace: si estás al lado de una referencia, la borra completa
      Backspace: () =>
        this.editor.commands.command(({ tr, state }) => {
          let isReference = false
          const { selection } = state
          const { empty, anchor } = selection

          if (!empty) {
            return false
          }

          state.doc.nodesBetween(anchor - 1, anchor, (node, pos) => {
            if (node.type.name === this.name) {
              isReference = true
              tr.insertText('', pos, pos + node.nodeSize)
              return false
            }
          })

          return isReference
        })
    }
  }
})
