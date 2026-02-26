import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import type { EditorState, Transaction } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

export const searchHighlightPluginKey = new PluginKey('searchHighlight')

interface SearchState {
  searchTerm: string
  currentIndex: number
}

export interface SearchHighlightStorage {
  matchCount: number
  matchPositions: Array<{ from: number; to: number }>
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    searchHighlight: {
      setSearchTerm: (searchTerm: string) => ReturnType
      setCurrentMatchIndex: (index: number) => ReturnType
    }
  }
}

function buildDecorations(
  doc: EditorState['doc'],
  searchTerm: string,
  currentIndex: number,
  storage: SearchHighlightStorage
): DecorationSet {
  if (!searchTerm) {
    storage.matchCount = 0
    storage.matchPositions = []
    return DecorationSet.empty
  }

  const decorations: Decoration[] = []
  const positions: Array<{ from: number; to: number }> = []
  const searchLower = searchTerm.toLowerCase()

  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return

    const text = node.text.toLowerCase()
    let startIndex = 0

    while (startIndex < text.length) {
      const foundIndex = text.indexOf(searchLower, startIndex)
      if (foundIndex === -1) break

      const from = pos + foundIndex
      const to = from + searchTerm.length

      positions.push({ from, to })
      startIndex = foundIndex + 1
    }
  })

  positions.forEach((position, index) => {
    const cssClass =
      index === currentIndex
        ? 'search-highlight search-highlight--current'
        : 'search-highlight'

    decorations.push(Decoration.inline(position.from, position.to, { class: cssClass }))
  })

  storage.matchCount = positions.length
  storage.matchPositions = positions

  return DecorationSet.create(doc, decorations)
}

export const SearchHighlight = Extension.create<Record<string, never>, SearchHighlightStorage>({
  name: 'searchHighlight',

  addStorage() {
    return {
      matchCount: 0,
      matchPositions: [],
    }
  },

  addCommands() {
    return {
      setSearchTerm:
        (searchTerm: string) =>
        ({ tr, dispatch }) => {
          if (dispatch) {
            tr.setMeta(searchHighlightPluginKey, {
              searchTerm,
              currentIndex: 0,
            } satisfies SearchState)
            dispatch(tr)
          }
          return true
        },
      setCurrentMatchIndex:
        (index: number) =>
        ({ tr, dispatch }) => {
          if (dispatch) {
            tr.setMeta(searchHighlightPluginKey, {
              currentIndex: index,
            })
            dispatch(tr)
          }
          return true
        },
    }
  },

  addProseMirrorPlugins() {
    const storage = this.storage

    return [
      new Plugin({
        key: searchHighlightPluginKey,
        state: {
          init(): { decorationSet: DecorationSet; search: SearchState } {
            return {
              decorationSet: DecorationSet.empty,
              search: { searchTerm: '', currentIndex: 0 },
            }
          },
          apply(
            tr: Transaction,
            prev: { decorationSet: DecorationSet; search: SearchState },
            _oldState: EditorState,
            newState: EditorState
          ) {
            const meta = tr.getMeta(searchHighlightPluginKey)

            let search = prev.search

            if (meta) {
              search = {
                searchTerm: meta.searchTerm ?? search.searchTerm,
                currentIndex: meta.currentIndex ?? 0,
              }
            }

            const docChanged = tr.docChanged
            const searchChanged = meta !== undefined

            if (!docChanged && !searchChanged) {
              return prev
            }

            const decorationSet = buildDecorations(
              newState.doc,
              search.searchTerm,
              search.currentIndex,
              storage
            )

            return { decorationSet, search }
          },
        },
        props: {
          decorations(state) {
            const pluginState = this.getState(state)
            return pluginState?.decorationSet ?? DecorationSet.empty
          },
        },
      }),
    ]
  },
})
