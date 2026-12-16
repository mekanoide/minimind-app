import { Extension } from '@tiptap/core'
import type { MarkdownManager } from '@tiptap/markdown'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'

export type MarkdownLengthLimitOptions = {
  /** Maximum length of the serialized Markdown; null disables the limit. */
  limit: number | null
}

/**
 * Bounds the Markdown the editor writes back, not just its visible text.
 *
 * `CharacterCount` limits text characters and trims pastes, but the stored
 * body is Markdown: formatting markers count toward the entry's length too.
 * A document that is already over the limit may still shrink, so an older
 * entry can be edited down instead of being locked.
 */
export const MarkdownLengthLimit = Extension.create<MarkdownLengthLimitOptions>({
  name: 'markdownLengthLimit',

  addOptions() {
    return { limit: null }
  },

  addProseMirrorPlugins() {
    const limit = this.options.limit
    if (limit === null || limit === 0) return []

    const manager: MarkdownManager | undefined = this.editor.markdown
    if (!manager) {
      throw new Error('MarkdownLengthLimit requires the Markdown extension')
    }

    const lengthOf = (doc: ProseMirrorNode): number =>
      manager.serialize(doc.toJSON()).length

    return [
      new Plugin({
        key: new PluginKey('markdownLengthLimit'),
        filterTransaction: (transaction, state) => {
          if (!transaction.docChanged) return true
          const previousLength = lengthOf(state.doc)
          const nextLength = lengthOf(transaction.doc)
          if (nextLength <= limit) return true
          if (previousLength > limit && nextLength <= previousLength) return true
          return false
        }
      })
    ]
  }
})
