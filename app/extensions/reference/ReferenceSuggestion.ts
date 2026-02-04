// extensions/ReferenceSuggestion.ts
import { Extension } from '@tiptap/core'
import Suggestion, { SuggestionOptions } from '@tiptap/suggestion'
import { VueRenderer } from '@tiptap/vue-3'
import tippy, { Instance as TippyInstance } from 'tippy.js'
import ReferenceSuggestionList from '../../components/ReferenceSuggestionList.vue'
import type { Reference } from '../../../types/content'

export interface ReferenceSuggestionOptions {
  suggestion: Omit<SuggestionOptions, 'editor'> & {
    items: (props: { query: string }) => Reference[] | Promise<Reference[]>
    onCreateNew?: (
      query: string
    ) => Promise<{ id: string; name: string }> | { id: string; name: string }
  }
}

export const ReferenceSuggestion = Extension.create<ReferenceSuggestionOptions>(
  {
    name: 'referenceSuggestion',

    addOptions() {
      return {
        suggestion: {
          char: '@',
          startOfLine: false,

          items: async () => [],

          onCreateNew: undefined,

          command: ({ editor, range, props }) => {
            editor
              .chain()
              .focus()
              .deleteRange(range)
              .setReference({
                id: props.id,
                name: props.name
              })
              .run()

            editor.commands.insertContent(' ')
          },

          allow: ({ editor, range }) => {
            const $from = editor.state.doc.resolve(range.from)
            const type = editor.schema.nodes.paragraph

            return $from.parent.type === type
          },

          render: () => {
            let component: VueRenderer
            let popup: TippyInstance[]

            return {
              onStart: (props) => {
                component = new VueRenderer(ReferenceSuggestionList, {
                  props: {
                    ...props,
                    // Pasar el handler de creación
                    onCreateNew: async (query: string) => {
                      if (this.options.suggestion.onCreateNew) {
                        const newRef =
                          await this.options.suggestion.onCreateNew(query)
                        props.command(newRef)
                      }
                    }
                  },
                  editor: props.editor
                })

                if (!props.clientRect) {
                  return
                }

                popup = tippy('body', {
                  getReferenceClientRect: props.clientRect as any,
                  appendTo: () => document.body,
                  content: component.element,
                  showOnCreate: true,
                  interactive: true,
                  trigger: 'manual',
                  placement: 'bottom-start',
                  maxWidth: 'none'
                })
              },

              onUpdate(props) {
                component.updateProps(props)

                if (!props.clientRect) {
                  return
                }

                popup[0].setProps({
                  getReferenceClientRect: props.clientRect as any
                })
              },

              onKeyDown(props) {
                if (props.event.key === 'Escape') {
                  popup[0].hide()
                  return true
                }

                return (component.ref as any)?.onKeyDown(props)
              },

              onExit() {
                popup[0].destroy()
                component.destroy()
              }
            }
          }
        }
      }
    },

    addProseMirrorPlugins() {
      return [
        Suggestion({
          editor: this.editor,
          ...this.options.suggestion
        })
      ]
    }
  }
)
