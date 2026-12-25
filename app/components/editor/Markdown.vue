<script setup lang="ts">
import { useEditor, EditorContent } from '@tiptap/vue-3'
import type { Editor } from '@tiptap/vue-3'
import type { Storage } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { CharacterCount, Placeholder } from '@tiptap/extensions'
import { Markdown } from '@tiptap/markdown'
import { CustomCodeBlock } from '../../utils/editor/extensions/CustomCodeBlock'
import Typography from '@tiptap/extension-typography'
import Link from '@tiptap/extension-link'
import { ListKeymap, TaskList } from '@tiptap/extension-list'
import { TableKit } from '@tiptap/extension-table'
import { all, createLowlight } from 'lowlight'
import css from 'highlight.js/lib/languages/css'
import js from 'highlight.js/lib/languages/javascript'
import ts from 'highlight.js/lib/languages/typescript'
import html from 'highlight.js/lib/languages/xml'
import python from 'highlight.js/lib/languages/python'
import { TabExtension } from '../../utils/editor/extensions/TabExtension'
import { SearchHighlight } from '../../utils/editor/extensions/SearchHighlight'
import { MarkdownClipboard } from '../../utils/editor/extensions/MarkdownClipboard'
import { MarkdownTableInput } from '../../utils/editor/extensions/MarkdownTableInput'
import { MarkdownLengthLimit } from '../../utils/editor/extensions/MarkdownLengthLimit'
import { TypographyEmDash } from '../../utils/editor/extensions/TypographyEmDash'
import { ChecklistItem } from '../../utils/editor/extensions/ChecklistItem'
import { SafeBlockMath, SafeInlineMath } from '../../utils/editor/extensions/Mathematics'
import { MermaidBlock } from '../../utils/editor/extensions/MermaidBlock'
import { KATEX_OPTIONS } from '../../utils/math'
import { TableMenu } from '../../utils/editor/extensions/TableMenu'
import { TableMenuView } from '../../utils/editor/extensions/TableMenuView'
import { htmlCarriesMarkdownStyles } from '../../utils/editor/markdown'
import { DOMParser } from '@tiptap/pm/model'
import { TextSelection } from '@tiptap/pm/state'
import Collaboration from '@tiptap/extension-collaboration'
import CollaborationCaret from '@tiptap/extension-collaboration-caret'
import type { Doc } from 'yjs'
import type { Awareness } from 'y-protocols/awareness'
import { DOCUMENT_BODY_FIELD, hasBodyContent } from '../../services/document-crdt'

const props = withDefaults(
  defineProps<{
    placeholder?: string
    /** Accessible name for the editable body. */
    label?: string
    /**
     * Yjs document backing this editor (ADR-0005). When present the body is
     * bound to a `Y.XmlFragment`, so concurrent edits merge instead of
     * overwriting each other; the Markdown model keeps receiving the projection.
     */
    collab?: { doc: Doc; field?: string; awareness?: Awareness | null } | null
    /** Markdown written into an empty collaborative document on first open. */
    seedMarkdown?: string
    /**
     * Focus the body on mount. Off for editors that are always on screen (the
     * document composer), which must not steal the focus of the page.
     */
    autofocus?: boolean
    /** Whether the body accepts edits. Off in a read-only Space. */
    editable?: boolean
    /** Maximum Markdown length; null leaves the body unlimited. */
    maxLength?: number | null
  }>(),
  {
    placeholder: '',
    label: '',
    collab: null,
    seedMarkdown: '',
    autofocus: true,
    editable: true,
    maxLength: null
  }
)

const content = defineModel<string>()
const editorContainer = useTemplateRef('editorContainer')
const searchStore = useSearchStore()
const counterId = useId()
const currentLength = computed(() => content.value?.length ?? 0)
const showCounter = computed(() => Boolean(props.maxLength) && currentLength.value > 0)

const lowlight = createLowlight(all)

lowlight.register('html', html)
lowlight.register('js', js)
lowlight.register('ts', ts)
lowlight.register('css', css)
lowlight.register('python', python)

interface SearchHighlightStorage {
  matchCount: number
  matchPositions: Array<{ from: number; to: number }>
}

interface CustomStorage extends Storage {
  searchHighlight: SearchHighlightStorage
}

const isCollaborative = computed(() => props.collab?.doc != null)

const editor = useEditor({
  editable: props.editable,
  // With collaboration the content comes from the Y.Doc; passing Markdown here
  // would insert a second copy of the body on merge.
  content: isCollaborative.value ? undefined : (content.value ?? ''),
  // `@tiptap/markdown` owns the string → JSON conversion. It must be absent
  // while collaborating: the extension throws when `contentType: 'markdown'`
  // is combined with a non-string content.
  ...(isCollaborative.value ? {} : { contentType: 'markdown' as const }),
  extensions: [
    StarterKit.configure({
      codeBlock: false,
      // The configured Link below is the only link extension: two of them share
      // the name `link` and Tiptap warns about the duplicate.
      link: false,
      // Collaboration brings its own history.
      undoRedo: isCollaborative.value ? false : { depth: 100 },
      // `ChecklistItem` handles Backspace for task items itself: the default
      // `ListKeymap` lift turns an empty checklist line into a blank paragraph
      // and splits the list instead of deleting the line.
      listKeymap: false
    }),
    ListKeymap.configure({
      listTypes: [{ itemName: 'listItem', wrapperNames: ['bulletList', 'orderedList'] }]
    }),
    Placeholder.configure({ placeholder: props.placeholder }),
    CustomCodeBlock.configure({
      lowlight,
      enableTabIndentation: true,
      tabSize: 2
    }),
    Markdown,
    MarkdownClipboard,
    Link.configure({
      openOnClick: true,
      autolink: true,
      defaultProtocol: 'https'
    }),
    TabExtension,
    SearchHighlight,
    CharacterCount.configure({ limit: props.maxLength, autoTrim: false }),
    MarkdownLengthLimit.configure({ limit: props.maxLength }),
    // Disable Typography's em-dash rule so it cannot turn the `--` of a GFM
    // separator row into `—` while it is typed; TypographyEmDash restores the
    // replacement everywhere except on that separator line.
    Typography.configure({ emDash: false }),
    TypographyEmDash,
    TaskList,
    ChecklistItem.configure({ nested: true }),
    TableKit.configure({ table: { View: TableMenuView } }),
    MarkdownTableInput,
    // Each node is configured on its own (not through the container
    // `Mathematics` extension) so the display mode is fixed per node.
    SafeInlineMath.configure({
      katexOptions: { ...KATEX_OPTIONS, displayMode: false },
      onClick: (node, pos) => openMathEditor('inline', pos, String(node.attrs.latex ?? ''))
    }),
    SafeBlockMath.configure({
      katexOptions: { ...KATEX_OPTIONS, displayMode: true },
      onClick: (node, pos) => openMathEditor('block', pos, String(node.attrs.latex ?? ''))
    }),
    MermaidBlock.configure({
      onClick: (node, pos) => openDiagramEditor(pos, String(node.attrs.code ?? ''))
    }),
    TableMenu,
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
                      (
                        props.collab.awareness.getLocalState()?.user as
                          | { name?: string }
                          | undefined
                      )?.name ?? '',
                    color:
                      (
                        props.collab.awareness.getLocalState()?.user as
                          | { color?: string }
                          | undefined
                      )?.color ?? ''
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
      class: 'prose h-full focus:outline-none',
      ...(props.label ? { 'aria-label': props.label } : {})
    },
    handlePaste: (view, event) => {
      const clipboard = event.clipboardData
      if (!clipboard) return false
      if (event.shiftKey) return false
      if (Array.from(clipboard.types).includes('Files')) return false
      // Inside a code block the paste is source text, not Markdown.
      if (view.state.selection.$from.parent.type.spec.code) return false

      const text = clipboard.getData('text/plain')
      if (!text || !text.trim()) return false

      const activeEditor = editor.value
      const markdown = activeEditor?.markdown
      if (!activeEditor || !markdown) return false

      const remaining =
        props.maxLength === null || props.maxLength === undefined
          ? null
          : Math.max(0, props.maxLength - activeEditor.getMarkdown().length)

      const before = view.state.doc
      /**
       * Report the paste as handled only when it changed the document. A command
       * that cannot apply where the caret sits must fall through to ProseMirror,
       * otherwise the paste is swallowed and nothing happens.
       */
      const handled = (): boolean => !view.state.doc.eq(before)

      const vscode = clipboard.getData('vscode-editor-data')
      const html = clipboard.getData('text/html')

      try {
        // Rich HTML (docs, web pages, word processors) keeps its formatting: parse
        // it and insert it block-aware, so the first heading/list is not flattened
        // into the paragraph at the cursor. ProseMirror slices (a copy from this or
        // another Tiptap editor) carry their exact open boundaries: leave those to
        // ProseMirror.
        if (!vscode && htmlCarriesMarkdownStyles(html)) {
          if (html.includes('data-pm-slice')) return false
          const dom = document.createElement('div')
          dom.innerHTML = html
          const content = DOMParser.fromSchema(view.state.schema).parseSlice(dom, {
            preserveWhitespace: false
          }).content
          if (content.childCount === 0) return false
          const child = content.firstChild
          const single = content.childCount === 1 && child?.type.name === 'paragraph'
          activeEditor.commands.insertContent(
            single && child ? child.content.toJSON() : content.toJSON()
          )
          return handled()
        }

        // VSCode (or plain text): parse the clipboard as Markdown. Slice the
        // source first so a long paste fills the remaining budget instead of
        // being rejected whole by the length limit.
        const source = remaining === null ? text : text.slice(0, remaining)
        const nodes = markdown.parse(source).content ?? []
        if (nodes.length === 0) return false
        if (nodes.length === 1 && nodes[0]?.type === 'paragraph') {
          const inline = nodes[0].content ?? []
          if (inline.length === 0) return false
          activeEditor.commands.insertContent(inline)
        } else {
          activeEditor.commands.insertContent(nodes)
        }
        return handled()
      } catch {
        // A node type the schema does not know, or a slice that cannot fit the
        // caret: let ProseMirror handle the paste instead of losing it.
        return false
      }
    }
  },
  onCreate: ({ editor }) => {
    // A collaborative document that only has a Markdown projection (content
    // written before the CRDT landed) is seeded once, here, where a ProseMirror
    // view exists to turn Markdown into Yjs operations.
    if (props.collab?.doc && props.seedMarkdown && !hasBodyContent(props.collab.doc)) {
      editor.commands.setContent(props.seedMarkdown, {
        contentType: 'markdown'
      })
    }
    /*
     * A collaborative body written before the diagram node existed keeps its
     * fence as a code block: the Y.Doc is the source of truth, so the Markdown
     * projection no longer re-parses it. Convert those blocks once on open.
     */
    if (props.collab) {
      nextTick(() => editor.commands.convertMermaidCodeBlocks())
    }
    if (props.autofocus) editor.commands.focus('start')
  },
  onUpdate: ({ editor }) => {
    // No trimming: `getMarkdown()` spells a leading or trailing empty
    // paragraph as leading or trailing line breaks, and cutting them would
    // lose the blank line the user just typed.
    content.value = editor.getMarkdown()
  }
})

watch(content, (newValue) => {
  if (!editor.value) return
  // The Y.Doc is the source of truth while collaborating; writing the model
  // back into the editor would duplicate remote edits.
  if (isCollaborative.value) return
  if (newValue !== editor.value.getMarkdown()) {
    editor.value.commands.setContent(newValue ?? '', {
      contentType: 'markdown'
    })
  }
})

watchEffect(() => {
  const dom = editor.value?.view.dom
  if (!dom) return
  if (showCounter.value) dom.setAttribute('aria-describedby', counterId)
  else dom.removeAttribute('aria-describedby')
})

watch(
  () => props.editable,
  (editable) => {
    editor.value?.setEditable(editable)
  }
)

/** Focus command for hosts that focus the body themselves (composer). */
function focusStart(): void {
  editor.value?.commands.focus('start')
}

defineExpose({ focusStart })

type MathDialogState = {
  /** `null` while inserting: the dialog picks inline or block from the source. */
  kind: 'inline' | 'block' | null
  latex: string
  /** Position of the node being edited; `null` when the dialog inserts one. */
  pos: number | null
}

type DiagramDialogState = {
  code: string
  /** Position of the node being edited; `null` when the dialog inserts one. */
  pos: number | null
  insertAt: number
}

const mathDialog = ref<MathDialogState | null>(null)
const diagramDialog = ref<DiagramDialogState | null>(null)

const mathOpen = computed({
  get: () => mathDialog.value !== null,
  set: (open) => {
    if (!open) mathDialog.value = null
  }
})

const diagramOpen = computed({
  get: () => diagramDialog.value !== null,
  set: (open) => {
    if (!open) diagramDialog.value = null
  }
})

/**
 * Where a block can land: before the empty top-level line the insert menu is
 * anchored to, or at the cursor when that line is nested in a list or quote.
 */
function blockInsertPos(active: Editor): number {
  const { $from } = active.state.selection
  return $from.depth === 1 ? $from.before(1) : $from.pos
}

function openMathFromMenu(): void {
  const active = editor.value
  if (!active || !props.editable) return
  mathDialog.value = { kind: null, latex: '', pos: null }
}

function openDiagramFromMenu(): void {
  const active = editor.value
  if (!active || !props.editable) return
  diagramDialog.value = { code: '', pos: null, insertAt: blockInsertPos(active) }
}

function openMathEditor(kind: 'inline' | 'block', pos: number, latex: string): void {
  if (!props.editable) return
  mathDialog.value = { kind, latex, pos }
}

function openDiagramEditor(pos: number, code: string): void {
  if (!props.editable) return
  diagramDialog.value = { code, pos, insertAt: pos }
}

/** The kind of the formula node at `pos`, or `null` when there is none. */
function mathKindAt(active: Editor, pos: number): 'inline' | 'block' | null {
  const name = active.state.doc.nodeAt(pos)?.type.name
  if (name === 'inlineMath') return 'inline'
  if (name === 'blockMath') return 'block'
  return null
}

/** Where a formula of `kind` lands: at the caret, or before the empty line. */
function mathInsertPos(active: Editor, kind: 'inline' | 'block'): number {
  return kind === 'inline' ? active.state.selection.from : blockInsertPos(active)
}

/**
 * Writes the dialog's source into the document as it changes, like any other
 * edit in the editor: nothing is waiting for a confirm step.
 *
 * An empty source means the formula is gone, so the node is removed and the
 * dialog goes back to inserting one where it stood.
 */
function applyMath(latex: string, kind: 'inline' | 'block'): void {
  const state = mathDialog.value
  const active = editor.value
  if (!state || !active) return

  const currentPos = state.pos
  const currentKind = currentPos === null ? null : mathKindAt(active, currentPos)

  if (!latex) {
    if (currentPos !== null && currentKind === 'inline') {
      active.commands.deleteInlineMath({ pos: currentPos })
    } else if (currentPos !== null && currentKind === 'block') {
      active.commands.deleteBlockMath({ pos: currentPos })
    }
    state.pos = null
    return
  }

  // A node cannot switch between inline and block, so a source that changes
  // group replaces it: the old formula is removed and the new one inserted.
  if (currentPos !== null && currentKind !== null && currentKind !== kind) {
    if (currentKind === 'inline') active.commands.deleteInlineMath({ pos: currentPos })
    else active.commands.deleteBlockMath({ pos: currentPos })
    state.pos = null
  } else if (currentPos !== null && currentKind === null) {
    // The node vanished under the dialog (a remote edit): insert a fresh one.
    state.pos = null
  }

  const pos = state.pos
  if (pos !== null) {
    // Opening the dialog re-emits the source it already has: skip that write.
    if (active.state.doc.nodeAt(pos)?.attrs.latex === latex) return
    if (kind === 'inline') active.commands.updateInlineMath({ latex, pos })
    else active.commands.updateBlockMath({ latex, pos })
    return
  }

  const insertPos = mathInsertPos(active, kind)
  const inserted =
    kind === 'inline'
      ? active.commands.insertInlineMath({ latex, pos: insertPos })
      : active.commands.insertBlockMath({ latex, pos: insertPos })
  if (!inserted) return
  state.pos = insertPos
  // The command leaves the caret on the new node, and the next keystroke
  // would replace (delete) the formula. Park the caret right after it.
  const node = active.state.doc.nodeAt(insertPos)
  const after = node
    ? TextSelection.near(active.state.doc.resolve(insertPos + node.nodeSize), 1)
    : null
  if (after) active.commands.setTextSelection({ from: after.from, to: after.to })
}

/**
 * Writes the dialog's source into the document. The dialog debounces this: each
 * write re-renders the diagram in the editor.
 *
 * An empty source removes the diagram and points the dialog back at the place
 * where it stood.
 */
function applyDiagram(code: string): void {
  const state = diagramDialog.value
  const active = editor.value
  if (!state || !active) return

  if (!code) {
    if (state.pos === null) return
    const node = active.state.doc.nodeAt(state.pos)
    if (node) {
      const tr = active.state.tr.delete(state.pos, state.pos + node.nodeSize)
      active.view.dispatch(tr)
    }
    state.insertAt = state.pos
    state.pos = null
    return
  }

  if (state.pos === null) {
    const pos = state.insertAt
    if (!active.commands.insertMermaid({ code, pos })) return
    state.pos = pos
    const node = active.state.doc.nodeAt(pos)
    const after = node ? TextSelection.near(active.state.doc.resolve(pos + node.nodeSize), 1) : null
    if (after) active.commands.setTextSelection({ from: after.from, to: after.to })
    return
  }

  if (active.state.doc.nodeAt(state.pos)?.attrs.code === code) return
  active.commands.updateMermaid({ code, pos: state.pos })
}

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
    <p
      v-if="showCounter"
      :id="counterId"
      class="mt-8 text-xs text-muted tabular-nums"
    >
      <span class="sr-only">
        {{ $t('editor.character_count', { count: currentLength, max: maxLength }) }}
      </span>
      <span aria-hidden="true">{{ currentLength }}/{{ maxLength }}</span>
    </p>
    <EditorBubbleToolbar v-if="editor" :editor="editor" :teleport-target="editorContainer" />
    <EditorInsertMenu
      v-if="editor"
      :editor="editor"
      @insert-math="openMathFromMenu"
      @insert-diagram="openDiagramFromMenu"
    />
    <EditorMathDialog
      v-if="mathDialog"
      v-model="mathOpen"
      :kind="mathDialog.kind"
      :initial-latex="mathDialog.latex"
      @update="applyMath"
    />
    <EditorDiagramDialog
      v-if="diagramDialog"
      v-model="diagramOpen"
      :initial-code="diagramDialog.code"
      @update="applyDiagram"
    />
  </section>
</template>
