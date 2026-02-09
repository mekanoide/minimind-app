import { Node } from '@tiptap/core'
import type { AnyCommands, RawCommands } from '@tiptap/core'

export const Reference = Node.create({
  name: 'reference',

  // Configuración básica
  group: 'inline', // Se comporta como texto inline
  inline: true, // Puede estar dentro de un párrafo
  atom: true, // No se puede editar su contenido interno

  // Definir qué atributos tiene este nodo
  addAttributes() {
    return {
      id: {
        default: null
      },
      label: {
        default: null
      }
    }
  },

  // Cómo se renderiza como HTML
  renderHTML({ node }) {
    return [
      'span',
      {
        'data-type': 'reference',
        'data-id': node.attrs.id,
        class: 'reference'
      },
      `#${node.attrs.label}`
    ]
  },

  // Cómo se parsea desde HTML (importante para pegar contenido)
  parseHTML() {
    return [
      {
        tag: 'span[data-type="reference"]',
        getAttrs: (element) => {
          return {
            id: element.getAttribute('data-id'),
            label: element.textContent?.replace('#', '')
          }
        }
      }
    ]
  },

  // Comando para insertar una referencia
  addCommands(): Partial<RawCommands> {
    return {
      setReference:
        (attributes: unknown) =>
        ({ commands }: AnyCommands) => {
          return commands.insertContent({
            type: this.name,
            attrs: attributes
          })
        }
    }
  }
})
