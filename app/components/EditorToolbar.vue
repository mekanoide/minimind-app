<script lang="ts" setup>
import type { Editor } from '@tiptap/vue-3'

defineProps<{ editor: Editor }>()

const emit = defineEmits<{
  (e: 'open-link-dialog'): void
  (e: 'convert-math'): void
}>()
</script>

<template>
  <ToolbarButton
    icon="i-mingcute-bold-line"
    :label="$t('editor.bold')"
    :active="editor.isActive('bold')"
    @click="editor.chain().focus().toggleBold().run()"
  />
  <ToolbarButton
    icon="i-mingcute-italic-line"
    :label="$t('editor.italic')"
    :active="editor.isActive('italic')"
    @click="editor.chain().focus().toggleItalic().run()"
  />
  <ToolbarButton
    icon="i-mingcute-underline-line"
    :label="$t('editor.underline')"
    :active="editor.isActive('underline')"
    @click="editor.chain().focus().toggleUnderline().run()"
  />
  <ToolbarButton
    icon="i-mingcute-strikethrough-line"
    :label="$t('editor.strikethrough')"
    :active="editor.isActive('strike')"
    @click="editor.chain().focus().toggleStrike().run()"
  />
  <ToolbarButton
    icon="i-mingcute-link-line"
    :label="$t('editor.link')"
    :active="editor.isActive('link')"
    @click="emit('open-link-dialog')"
  />
  <ToolbarButton
    icon="i-mingcute-formula-line"
    :label="$t('editor.convert_math')"
    :active="editor.isActive('inlineMath')"
    @click="emit('convert-math')"
  />
  <USeparator orientation="vertical" position="center" class="mx-2 h-8 self-center" />
  <ToolbarButton
    icon="i-mingcute-list-check-line"
    :label="$t('editor.bullet_list')"
    :active="editor.isActive('bulletList')"
    @click="editor.chain().focus().toggleBulletList().run()"
  />
  <ToolbarButton
    icon="i-mingcute-list-ordered-line"
    :label="$t('editor.ordered_list')"
    :active="editor.isActive('orderedList')"
    @click="editor.chain().focus().toggleOrderedList().run()"
  />
  <ToolbarButton
    icon="i-mingcute-list-check-2-line"
    :label="$t('editor.check_list')"
    :active="editor.isActive('taskList')"
    @click="editor.chain().focus().toggleTaskList().run()"
  />
  <ToolbarButton
    icon="i-mingcute-code-line"
    :label="$t('editor.code_block')"
    :active="editor.isActive('codeBlock')"
    @click="editor.chain().focus().toggleCodeBlock().run()"
  />
  <USeparator orientation="vertical" position="center" class="mx-2 h-8 self-center" />
  <ToolbarButton
    icon="i-mingcute-heading-1-line"
    :label="$t('editor.headings.h1')"
    :active="editor.isActive('heading', { level: 1 })"
    @click="editor.chain().focus().toggleHeading({ level: 1 }).run()"
  />
  <ToolbarButton
    icon="i-mingcute-heading-2-line"
    :label="$t('editor.headings.h2')"
    :active="editor.isActive('heading', { level: 2 })"
    @click="editor.chain().focus().toggleHeading({ level: 2 }).run()"
  />
  <ToolbarButton
    icon="i-mingcute-heading-3-line"
    :label="$t('editor.headings.h3')"
    :active="editor.isActive('heading', { level: 3 })"
    @click="editor.chain().focus().toggleHeading({ level: 3 }).run()"
  />
  <ToolbarButton
    icon="i-mingcute-paragraph-line"
    :label="$t('editor.normal_text')"
    :active="editor.isActive('paragraph')"
    @click="editor.chain().focus().setParagraph().run()"
  />
</template>
