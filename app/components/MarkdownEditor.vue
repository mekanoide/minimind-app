<script setup lang="ts">
import { useEditor, EditorContent } from '@tiptap/vue-3'
import { BubbleMenu } from '@tiptap/vue-3/menus'
import type { Storage } from '@tiptap/core'
/* import { CustomMarkdown } from '@/utils/editor/extensions/CustomMarkdown' */
import StarterKit from '@tiptap/starter-kit'
import { CharacterCount, Placeholder, UndoRedo } from '@tiptap/extensions'
import { Markdown } from 'tiptap-markdown'
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight'
import Typography from '@tiptap/extension-typography'
import { TaskList, TaskItem } from '@tiptap/extension-list'
import { all, createLowlight } from 'lowlight'
import css from 'highlight.js/lib/languages/css'
import js from 'highlight.js/lib/languages/javascript'
import ts from 'highlight.js/lib/languages/typescript'
import html from 'highlight.js/lib/languages/xml'
import python from 'highlight.js/lib/languages/python'
import { TabExtension } from '../utils/editor/extensions/TabExtension'
import { useBreakpoints, breakpointsTailwind } from '@vueuse/core'

const props = defineProps<{
  placeholder?: string
}>()

const breakpoints = useBreakpoints(breakpointsTailwind)
const isDesktop = breakpoints.greaterOrEqual('md')

const content = defineModel<string>()
const isContentLoaded = ref<boolean>(false)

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

interface CustomStorage extends Storage {
  markdown: Markdown
}

const editor = useEditor({
  content: content.value,
  extensions: [
    StarterKit.configure({
      undoRedo: {
        depth: 100
      }
    }),
    Placeholder.configure({
      placeholder: props.placeholder || '...',
      emptyEditorClass: 'is-empty',
      emptyNodeClass: 'is-empty'
    }),
    CodeBlockLowlight.configure({
      lowlight,
      enableTabIndentation: true,
      tabSize: 2
    }),
    Markdown,
    TabExtension,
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
    label: t('normal_text'),
    value: 'normal',
    icon: 'i-mingcute-text-fill',
    onClick: () => {
      editor.value?.chain().focus().setParagraph().run()
    }
  },
  {
    label: t('headings.h1'),
    value: 'h1',
    icon: 'i-mingcute-heading-1-fill',
    onClick: () => {
      editor.value?.chain().focus().toggleHeading({ level: 1 }).run()
    }
  },
  {
    label: t('headings.h2'),
    value: 'h2',
    icon: 'i-mingcute-heading-2-fill',
    onClick: () => {
      editor.value?.chain().focus().toggleHeading({ level: 2 }).run()
    }
  },
  {
    label: t('headings.h3'),
    value: 'h3',
    icon: 'i-mingcute-heading-3-fill',
    onClick: () => {
      editor.value?.chain().focus().toggleHeading({ level: 3 }).run()
    }
  }
]

const textValue = ref<string>('normal')

const isTextSelected = computed(() => {
  if (!editor.value?.state.selection.empty) {
    return true
  }
  return false
})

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

onMounted(() => {
  nextTick(() => {
    isContentLoaded.value = true
  })
})

onBeforeUnmount(() => {
  editor.value?.destroy()
})
</script>

<template>
  <section
    class="mx-auto"
    style="width: min(100%, 80ch)"
  >
    <!-- Editor -->
    <EditorContent
      :editor="editor"
      class="p-6 md:py-8 overflow-y-auto"
    />
    <BubbleMenu
      v-if="editor && isDesktop"
      :editor="editor"
      class="flex gap-1 items-stretch bg-elevated/60 backdrop-blur-xl rounded-3xl p-2 shadow-2xl z-10"
      :options="{ placement: 'bottom' }"
    >
      <UButton
        icon="i-tabler-bold"
        variant="ghost"
        size="lg"
        class="text-neutral-900 dark:text-neutral-200 hover:bg-primary hover:text-neutral-900"
        active-class="bg-primary dark:bg-primary text-neutral-900! dark:text-neutral-900!"
        :active="editor.isActive('bold')"
        @click="editor.chain().focus().toggleBold().run()"
      />
      <UButton
        icon="i-tabler-italic"
        variant="ghost"
        size="lg"
        class="text-neutral-900 dark:text-neutral-200 hover:bg-primary hover:text-neutral-900"
        active-class="bg-primary dark:bg-primary text-neutral-900! dark:text-neutral-900!"
        :active="editor.isActive('italic')"
        @click="editor.chain().focus().toggleItalic().run()"
      />
      <UButton
        type="button"
        icon="i-tabler-underline"
        variant="ghost"
        size="lg"
        class="text-neutral-900 dark:text-neutral-200 hover:bg-primary hover:text-neutral-900"
        active-class="bg-primary dark:bg-primary text-neutral-900! dark:text-neutral-900!"
        :active="editor.isActive('underline')"
        @click="editor.chain().focus().toggleUnderline().run()"
      />
      <UButton
        icon="i-tabler-strikethrough"
        variant="ghost"
        size="lg"
        class="text-neutral-900 dark:text-neutral-200 hover:bg-primary hover:text-neutral-900"
        active-class="bg-primary dark:bg-primary text-neutral-900! dark:text-neutral-900!"
        :active="editor.isActive('strike')"
        @click="editor.chain().focus().toggleStrike().run()"
      />
      <div
        role="separator"
        class="mx-2 border-r border-neutral-900/10 dark:border-neutral-100/10"
      />
      <UButton
        icon="i-tabler-list"
        variant="ghost"
        size="lg"
        class="text-neutral-900 dark:text-neutral-200 hover:bg-primary hover:text-neutral-900"
        active-class="bg-primary dark:bg-primary text-neutral-900! dark:text-neutral-900!"
        :active="editor.isActive('bulletList')"
        @click="editor.chain().focus().toggleBulletList().run()"
      />
      <UButton
        icon="i-tabler-list-numbers"
        variant="ghost"
        size="lg"
        class="text-neutral-900 dark:text-neutral-200 hover:bg-primary hover:text-neutral-900"
        active-class="bg-primary dark:bg-primary text-neutral-900! dark:text-neutral-900!"
        :active="editor.isActive('orderedList')"
        @click="editor.chain().focus().toggleOrderedList().run()"
      />
      <UButton
        icon="i-tabler-code"
        variant="ghost"
        size="lg"
        class="text-neutral-900 dark:text-neutral-200 hover:bg-primary hover:text-neutral-900"
        active-class="bg-primary dark:bg-primary text-neutral-900! dark:text-neutral-900!"
        :active="editor.isActive('codeBlock')"
        @click="editor.chain().focus().toggleCodeBlock().run()"
      />
      <div
        role="separator"
        class="mx-2 border-r border-neutral-900/10 dark:border-neutral-100/10"
      />
      <UButton
        icon="i-mingcute-heading-1-fill"
        variant="ghost"
        size="lg"
        class="text-neutral-900 dark:text-neutral-200 hover:bg-primary hover:text-neutral-900"
        active-class="bg-primary dark:bg-primary text-neutral-900! dark:text-neutral-900!"
        :active="editor.isActive('heading', { level: 1 })"
        @click="editor.chain().focus().toggleHeading({ level: 1 }).run()"
      />
      <UButton
        icon="i-mingcute-heading-2-fill"
        variant="ghost"
        size="lg"
        class="text-neutral-900 dark:text-neutral-200 hover:bg-primary hover:text-neutral-900"
        active-class="bg-primary dark:bg-primary text-neutral-900! dark:text-neutral-900!"
        :active="editor.isActive('heading', { level: 2 })"
        @click="editor.chain().focus().toggleHeading({ level: 2 }).run()"
      />
      <UButton
        icon="i-mingcute-heading-3-fill"
        variant="ghost"
        size="lg"
        class="text-neutral-900 dark:text-neutral-200 hover:bg-primary hover:text-neutral-900"
        active-class="bg-primary dark:bg-primary text-neutral-900! dark:text-neutral-900!"
        :active="editor.isActive('heading', { level: 3 })"
        @click="editor.chain().focus().toggleHeading({ level: 3 }).run()"
      />
      <UButton
        icon="i-mingcute-text-fill"
        variant="ghost"
        size="lg"
        class="text-neutral-900 dark:text-neutral-200 hover:bg-primary hover:text-neutral-900"
        active-class="bg-primary dark:bg-primary text-neutral-900! dark:text-neutral-900!"
        :active="editor.isActive('paragraph')"
        @click="editor.chain().focus().setParagraph().run()"
      />
    </BubbleMenu>
    <StickyContainer
      v-else-if="editor && !isDesktop && isTextSelected"
      class="overflow-y-auto"
    >
      <div class="flex gap-1 items-center">
        <UButton
          icon="i-tabler-bold"
          variant="ghost"
          color="neutral"
          size="xl"
          class="text-neutral-900 dark:text-neutral-200 hover:bg-neutral-200 hover:dark:bg-neutral-800"
          active-class="bg-primary dark:bg-primary text-neutral-900! dark:text-neutral-900!"
          :active="editor.isActive('bold')"
          @click="editor.chain().focus().toggleBold().run()"
        />
        <UButton
          icon="i-tabler-italic"
          variant="ghost"
          color="neutral"
          size="xl"
          class="text-neutral-900 dark:text-neutral-200 hover:bg-neutral-200 hover:dark:bg-neutral-800"
          active-class="bg-primary dark:bg-primary text-neutral-900! dark:text-neutral-900!"
          :active="editor.isActive('italic')"
          @click="editor.chain().focus().toggleItalic().run()"
        />
        <UButton
          type="button"
          icon="i-tabler-underline"
          variant="ghost"
          color="neutral"
          size="xl"
          class="text-neutral-900 dark:text-neutral-200 hover:bg-neutral-200 hover:dark:bg-neutral-800"
          active-class="bg-primary dark:bg-primary text-neutral-900! dark:text-neutral-900!"
          :active="editor.isActive('underline')"
          @click="editor.chain().focus().toggleUnderline().run()"
        />
        <UButton
          icon="i-tabler-strikethrough"
          variant="ghost"
          color="neutral"
          size="xl"
          class="text-neutral-900 dark:text-neutral-200 hover:bg-neutral-200 hover:dark:bg-neutral-800"
          active-class="bg-primary dark:bg-primary text-neutral-900! dark:text-neutral-900!"
          :active="editor.isActive('strike')"
          @click="editor.chain().focus().toggleStrike().run()"
        />
        <div
          role="separator"
          class="mx-2 border-r border-neutral-900/10 dark:border-neutral-100/10"
        />
        <UButton
          icon="i-tabler-list"
          variant="ghost"
          color="neutral"
          size="xl"
          class="text-neutral-900 dark:text-neutral-200 hover:bg-neutral-200 hover:dark:bg-neutral-800"
          active-class="bg-primary dark:bg-primary text-neutral-900! dark:text-neutral-900!"
          :active="editor.isActive('bulletList')"
          @click="editor.chain().focus().toggleBulletList().run()"
        />
        <UButton
          icon="i-tabler-list-numbers"
          variant="ghost"
          color="neutral"
          size="xl"
          class="text-neutral-900 dark:text-neutral-200 hover:bg-neutral-200 hover:dark:bg-neutral-800"
          active-class="bg-primary dark:bg-primary text-neutral-900! dark:text-neutral-900!"
          :active="editor.isActive('orderedList')"
          @click="editor.chain().focus().toggleOrderedList().run()"
        />
        <UButton
          icon="i-tabler-code"
          variant="ghost"
          color="neutral"
          size="xl"
          class="text-neutral-900 dark:text-neutral-200 hover:bg-neutral-200 hover:dark:bg-neutral-800"
          active-class="bg-primary dark:bg-primary text-neutral-900! dark:text-neutral-900!"
          :active="editor.isActive('codeBlock')"
          @click="editor.chain().focus().toggleCodeBlock().run()"
        />
        <div
          role="separator"
          class="mx-2 border-r border-neutral-900/10 dark:border-neutral-100/10"
        />
        <UButton
          icon="i-mingcute-heading-1-fill"
          variant="ghost"
          color="neutral"
          size="xl"
          class="text-neutral-900 dark:text-neutral-200 hover:bg-neutral-200 hover:dark:bg-neutral-800"
          active-class="bg-primary dark:bg-primary text-neutral-900! dark:text-neutral-900!"
          :active="editor.isActive('heading', { level: 1 })"
          @click="editor.chain().focus().toggleHeading({ level: 1 }).run()"
        />
        <UButton
          icon="i-mingcute-heading-2-fill"
          variant="ghost"
          color="neutral"
          size="xl"
          class="text-neutral-900 dark:text-neutral-200 hover:bg-neutral-200 hover:dark:bg-neutral-800"
          active-class="bg-primary dark:bg-primary text-neutral-900! dark:text-neutral-900!"
          :active="editor.isActive('heading', { level: 2 })"
          @click="editor.chain().focus().toggleHeading({ level: 2 }).run()"
        />
        <UButton
          icon="i-mingcute-heading-3-fill"
          variant="ghost"
          color="neutral"
          size="xl"
          class="text-neutral-900 dark:text-neutral-200 hover:bg-neutral-200 hover:dark:bg-neutral-800"
          active-class="bg-primary dark:bg-primary text-neutral-900! dark:text-neutral-900!"
          :active="editor.isActive('heading', { level: 3 })"
          @click="editor.chain().focus().toggleHeading({ level: 3 }).run()"
        />
        <UButton
          icon="i-mingcute-text-fill"
          variant="ghost"
          color="neutral"
          size="xl"
          class="text-neutral-900 dark:text-neutral-200 hover:bg-neutral-200 hover:dark:bg-neutral-800"
          active-class="bg-primary dark:bg-primary text-neutral-900! dark:text-neutral-900!"
          :active="editor.isActive('paragraph')"
          @click="editor.chain().focus().setParagraph().run()"
        />
      </div>
    </StickyContainer>
    <footer
      v-if="editor"
      class="sticky bottom-2 mx-2 px-4 py-2 text-sm text-neutral-500 bg-elevated/60 rounded-3xl backdrop-blur-xl"
    >
      <div class="flex items-center">
        <span> {{ words }} {{ $t('words') }} </span>
        <span class="ml-6">
          {{ characters }}
          {{ $t('characters') }}
        </span>
      </div>
    </footer>
  </section>
</template>
