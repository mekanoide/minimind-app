import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight'

export const CustomCodeBlock = CodeBlockLowlight.extend({
  addProseMirrorPlugins() {
    const plugins = this.parent?.() || []
    return plugins.filter(
      p => !(p as any).key?.startsWith?.('codeBlockVSCodeHandler')
    )
  },
})
