<script setup lang="ts">
import { useEditor, EditorContent } from '@tiptap/vue-3'
import type { Storage } from '@tiptap/core'
/* import { CustomMarkdown } from '@/utils/editor/extensions/CustomMarkdown' */
import StarterKit from '@tiptap/starter-kit'
import { CharacterCount, Placeholder } from '@tiptap/extensions'
import { Markdown } from 'tiptap-markdown'
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight'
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

const { placeholder } = defineProps<{
  placeholder?: string
}>()

const editorContainer = useTemplateRef('editorContainer')
const content = defineModel<string>()
const isContentLoaded = ref<boolean>(false)
const searchStore = useSearchStore()

const lowlight = createLowlight(all)

const { t, locale } = useI18n()

lowlight.register('html', html)
lowlight.register('js', js)
lowlight.register('ts', ts)
lowlight.register('css', css)
lowlight.register('python', python)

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

const editor = useEditor({
  content: content.value,
  extensions: [
    StarterKit.configure({
      codeBlock: false,
      undoRedo: {
        depth: 100
      }
    }),
    Placeholder.configure({
      placeholder
    }),
    CodeBlockLowlight.configure({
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
    TaskItem.configure({
      nested: true
    })
  ],
  editorProps: {
    attributes: {
      spellcheck: 'false',
      class: 'prose h-full focus:outline-none'
    }
  },
  onCreate: ({ editor }) => {
    editor.commands.focus('start')
  },
  onUpdate: ({ editor }) => {
    const markdown = (editor.storage as CustomStorage).markdown.getMarkdown({})
    content.value = markdown
  }
})

const textOptions = [
  {
    label: t('editor.normal_text'),
    value: 'normal',
    icon: 'i-mingcute-text-fill',
    onClick: () => {
      editor.value?.chain().focus().setParagraph().run()
    }
  },
  {
    label: t('editor.headings.h1'),
    value: 'h1',
    icon: 'i-mingcute-heading-1-fill',
    onClick: () => {
      editor.value?.chain().focus().toggleHeading({ level: 1 }).run()
    }
  },
  {
    label: t('editor.headings.h2'),
    value: 'h2',
    icon: 'i-mingcute-heading-2-fill',
    onClick: () => {
      editor.value?.chain().focus().toggleHeading({ level: 2 }).run()
    }
  },
  {
    label: t('editor.headings.h3'),
    value: 'h3',
    icon: 'i-mingcute-heading-3-fill',
    onClick: () => {
      editor.value?.chain().focus().toggleHeading({ level: 3 }).run()
    }
  }
]

const textValue = ref<string>('normal')

const characters = computed(() => {
  return new Intl.NumberFormat(locale.value).format(
    editor.value?.storage.characterCount.characters() as number
  )
})

const words = computed(() => {
  return new Intl.NumberFormat(locale.value).format(
    editor.value?.storage.characterCount.words() as number
  )
})

watch(textValue, () => {
  textOptions.find((item) => item.value === textValue.value)?.onClick()
})

// Search
watch(
  () => searchStore.searchTerm,
  (term) => {
    if (!editor.value) return
    searchStore.currentMatchIndex = 0
    editor.value.commands.setSearchTerm(term)
    nextTick(() => {
      searchStore.totalMatches =
        (editor.value?.storage as CustomStorage).searchHighlight?.matchCount ??
        0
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
  nextTick(() => {
    isContentLoaded.value = true
  })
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
    <!-- Editor -->
    <EditorContent :editor="editor" />
    <ResponsiveBubbleMenu
      v-if="editor"
      :editor="editor"
      :teleport-target="editorContainer"
    />
    <!--     <footer
      v-if="editor"
      class="sticky bottom-2 px-4 py-2 text-sm text-neutral-500 bg-elevated/60 rounded-3xl backdrop-blur-xl"
    >
      <div class="flex items-center">
        <span> {{ words }} {{ $t('editor.words') }} </span>
        <span class="ml-6">
          {{ characters }}
          {{ $t('editor.characters') }}
        </span>
      </div>
    </footer> -->
  </section>
</template>
