import { Markdown } from 'tiptap-markdown'

export const CustomMarkdown = Markdown.extend({
  addSerializers() {
    return {
      paragraph: ({ node, state }: { node: any, state: any }) => {
        if (node.content.size === 1 && node.content.firstChild?.type.name === 'hardBreak') {
          state.write('\n\n')
          return
        }
        state.renderInline(node)
        state.closeBlock(node)
      }
    }
  }
})