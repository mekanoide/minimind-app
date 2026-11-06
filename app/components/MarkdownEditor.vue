<script setup lang="ts">
import { useEditor, EditorContent } from '@tiptap/vue-3'
import type { Storage } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { CharacterCount, Placeholder } from '@tiptap/extensions'
import { Markdown } from 'tiptap-markdown'
import { CustomCodeBlock } from '../utils/editor/extensions/CustomCodeBlock'
import Typography from '@tiptap/extension-typography'
import Link from '@tiptap/extension-link'
import { TaskList, TaskItem } from '@tiptap/extension-list'
import { all, createLowlight } from 'lowlight'
import css from 'highlight.js/lib/languages/css'
import js from 'highlight.js/lib/languages/javascript'
import ts from 'highlight.js/lib/languages/typescript'
import html from 'highlight.js/lib/languages/xml'
import python from 'highlight.js/lib/languages/python'
import { TabExtension } from '../utils/editor/extensions/TabExtension'
import { SearchHighlight } from '../utils/editor/extensions/SearchHighlight'
import markdownit from 'markdown-it'
import { DOMParser } from '@tiptap/pm/model'
import Collaboration from '@tiptap/extension-collaboration'
import CollaborationCaret from '@tiptap/extension-collaboration-caret'
import type { Doc } from 'yjs'
import type { Awareness } from 'y-protocols/awareness'
import {
  DOCUMENT_BODY_FIELD,
  hasBodyContent
} from '../services/document-crdt'

const props = withDefaults(
  defineProps<{
    placeholder?: string
    /**
     * Yjs document backing this editor (ADR-0005). When present the body is
     * bound to a `Y.XmlFragment`, so concurrent edits merge instead of
     * overwriting each other; the Markdown model keeps receiving the projection.
     */
    collab?: { doc: Doc; field?: string; awareness?: Awareness | null } | null
    /** Markdown written into an empty collaborative document on first open. */
    seedMarkdown?: string
  }>(),
  {
    placeholder: '',
    collab: null,
    seedMarkdown: ''
  }
)

const content = defineModel<string>()
const editorContainer = useTemplateRef('editorContainer')
const searchStore = useSearchStore()

const lowlight = createLowlight(all)

lowlight.register('html', html)
lowlight.register('js', js)
lowlight.register('ts', ts)
lowlight.register('css', css)
lowlight.register('python', python)

const mdParser = markdownit({ html: true, linkify: true, breaks: false })

const withoutNewLine =
  (renderer: any) =>
  (...args: any[]) => {
    const rendered = renderer(...args)
    if (rendered === '\n') return rendered
    if (rendered[rendered.length - 1] === '\n') return rendered.slice(0, -1)
    return rendered
  }

mdParser.renderer.rules.hardbreak = withoutNewLine(
  mdParser.renderer.rules.hardbreak
)
mdParser.renderer.rules.softbreak = withoutNewLine(
  mdParser.renderer.rules.softbreak
)
mdParser.renderer.rules.fence = withoutNewLine(mdParser.renderer.rules.fence)
mdParser.renderer.rules.code_block = withoutNewLine(
  mdParser.renderer.rules.code_block
)
mdParser.renderer.renderToken = withoutNewLine(
  mdParser.renderer.renderToken.bind(mdParser.renderer)
)

interface Markdown {
  getMarkdown: (options?: {
    hardLineBreaks?: boolean
    breaks?: boolean
    trailingBreak?: boolean
    transformNewlines?: boolean
  }) => string
}

interface SearchHighlightStorage {
  matchCount: number
  matchPositions: Array<{ from: number; to: number }>
}

interface CustomStorage extends Storage {
  markdown: Markdown
  searchHighlight: SearchHighlightStorage
}

const isCollaborative = computed(() => props.collab?.doc != null)

const editor = useEditor({
  // With collaboration the content comes from the Y.Doc; passing Markdown here
  // would insert a second copy of the body on merge.
  content: isCollaborative.value ? undefined : content.value,
  extensions: [
    StarterKit.configure({
      codeBlock: false,
      // Collaboration brings its own history.
      undoRedo: isCollaborative.value ? false : { depth: 100 }
    }),
    Placeholder.configure({ placeholder: props.placeholder }),
    CustomCodeBlock.configure({
      lowlight,
      enableTabIndentation: true,
      tabSize: 2
    }),
    Markdown.configure({
      transformPastedText: true,
      transformCopiedText: true
    }),
    Link.configure({
      openOnClick: true,
      autolink: true,
      defaultProtocol: 'https'
    }),
    TabExtension,
    SearchHighlight,
    CharacterCount,
    Typography,
    TaskList,
    TaskItem.configure({ nested: true }),
    ...(props.collab
      ? [
          Collaboration.configure({
            document: props.collab.doc,
            field: props.collab.field ?? DOCUMENT_BODY_FIELD
          }),
          ...(props.collab.awareness
            ? [
                CollaborationCaret.configure({
                  // This is not a Hocuspocus provider: the caret extension only
                  // needs `awareness` to read the peers' selections.
                  provider: { awareness: props.collab.awareness },
                  // The extension writes this into the local awareness state,
                  // so it must carry the colour too: a missing or non-hex
                  // colour renders every caret transparent.
                  user: {
                    name:
                      (props.collab.awareness.getLocalState()?.user as
                        | { name?: string }
                        | undefined)?.name ?? '',
                    color:
                      (props.collab.awareness.getLocalState()?.user as
                        | { color?: string }
                        | undefined)?.color ?? ''
                  }
                })
              ]
            : [])
        ]
      : [])
  ],
  editorProps: {
    attributes: {
      spellcheck: 'false',
      class: 'prose h-full focus:outline-none'
    },
    handlePaste: (view, event) => {
      if (!event.clipboardData) return false
      if (event.shiftKey) return false
      const vscode = event.clipboardData.getData('vscode-editor-data')
      if (!vscode) return false

      const text = event.clipboardData.getData('text/plain')
      if (!text) return false

      const renderedHTML = mdParser.render(text)
      const dom = document.createElement('div')
      dom.innerHTML = renderedHTML
      const parsedSlice = DOMParser.fromSchema(view.state.schema).parseSlice(
        dom,
        { preserveWhitespace: true }
      )

      view.dispatch(
        view.state.tr
          .replaceSelection(parsedSlice)
          .scrollIntoView()
          .setMeta('paste', true)
          .setMeta('uiEvent', 'paste')
      )
      return true
    }
  },
  onCreate: ({ editor }) => {
    // A collaborative document that only has a Markdown projection (content
    // written before the CRDT landed) is seeded once, here, where a ProseMirror
    // view exists to turn Markdown into Yjs operations.
    if (
      props.collab?.doc &&
      props.seedMarkdown &&
      !hasBodyContent(props.collab.doc)
    ) {
      editor.commands.setContent(props.seedMarkdown)
    }
    editor.commands.focus('start')
  },
  onUpdate: ({ editor }) => {
    const markdown = (editor.storage as CustomStorage).markdown.getMarkdown({})
    content.value = markdown
  }
})

watch(content, (newValue) => {
  if (!editor.value) return
  // The Y.Doc is the source of truth while collaborating; writing the model
  // back into the editor would duplicate remote edits.
  if (isCollaborative.value) return
  const currentMarkdown = (
    editor.value.storage as CustomStorage
  ).markdown.getMarkdown({})
  if (newValue !== currentMarkdown) {
    editor.value.commands.setContent(newValue || '')
  }
})

watch(
  () => searchStore.searchTerm,
  (term) => {
    if (!editor.value) return
    searchStore.currentMatchIndex = 0
    editor.value.commands.setSearchTerm(term)
    nextTick(() => {
      const storage = editor.value?.storage as CustomStorage | undefined
      searchStore.totalMatches = storage?.searchHighlight?.matchCount ?? 0
    })
  }
)

watch(
  () => searchStore.currentMatchIndex,
  (index) => {
    if (!editor.value) return
    editor.value.commands.setCurrentMatchIndex(index)
    nextTick(() => {
      editor.value?.view.dom
        .querySelector('.search-highlight--current')
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })
  }
)

function handleSearchKeydown(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
    e.preventDefault()
    searchStore.open()
  }
}

onMounted(() => {
  document.addEventListener('keydown', handleSearchKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', handleSearchKeydown)
  searchStore.close()
  editor.value?.destroy()
})
</script>

<template>
  <section ref="editorContainer">
    <EditorContent :editor="editor" />
    <ResponsiveBubbleMenu
      v-if="editor"
      :editor="editor"
      :teleport-target="editorContainer"
    />
  </section>
</template>
