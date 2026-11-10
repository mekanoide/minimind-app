import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import type { MarkdownManager } from '@tiptap/markdown'

/** Copy the selection as Markdown in the `text/plain` clipboard flavor. */
export const MarkdownClipboard = Extension.create({
  name: 'markdownClipboard',
  addProseMirrorPlugins() {
    // Placed next to `Markdown`, whose `onBeforeCreate` assigns the manager, so
    // it is set by the time plugins are built. Fail loudly instead of silently
    // copying nothing.
    const manager: MarkdownManager | undefined = this.editor.markdown
    if (!manager) {
      throw new Error('MarkdownClipboard requires the Markdown extension')
    }
    return [
      new Plugin({
        key: new PluginKey('markdownClipboard'),
        props: {
          // No trimming: a slice that starts or ends with an empty paragraph
          // encodes it as a leading or trailing line break, and dropping those
          // would drop the blank line on paste.
          clipboardTextSerializer: (slice) =>
            manager.serialize({
              type: 'doc',
              content: slice.content.toJSON()
            })
        }
      })
    ]
  }
})
