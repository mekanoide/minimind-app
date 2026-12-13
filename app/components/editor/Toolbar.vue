<script lang="ts" setup>
import type { Editor } from '@tiptap/vue-3'

defineProps<{ editor: Editor }>()

const emit = defineEmits<{
  (e: 'open-link-dialog'): void
  (e: 'convert-math'): void
}>()
</script>

<template>
  <UiToolbarButton
    icon="i-iconoven-bold"
    :label="$t('editor.bold')"
    :active="editor.isActive('bold')"
    @click="editor.chain().focus().toggleBold().run()"
  />
  <UiToolbarButton
    icon="i-iconoven-italic"
    :label="$t('editor.italic')"
    :active="editor.isActive('italic')"
    @click="editor.chain().focus().toggleItalic().run()"
  />
  <UiToolbarButton
    icon="i-iconoven-underline"
    :label="$t('editor.underline')"
    :active="editor.isActive('underline')"
    @click="editor.chain().focus().toggleUnderline().run()"
  />
  <UiToolbarButton
    icon="i-iconoven-strikethrough"
    :label="$t('editor.strikethrough')"
    :active="editor.isActive('strike')"
    @click="editor.chain().focus().toggleStrike().run()"
  />
  <UiToolbarButton
    icon="i-iconoven-link"
    :label="$t('editor.link')"
    :active="editor.isActive('link')"
    @click="emit('open-link-dialog')"
  />
  <UiToolbarButton
    icon="i-iconoven-math"
    :label="$t('editor.convert_math')"
    :active="editor.isActive('inlineMath')"
    @click="emit('convert-math')"
  />
  <USeparator orientation="vertical" position="center" class="mx-2 h-8 self-center" />
  <UiToolbarButton
    icon="i-iconoven-list-bullet"
    :label="$t('editor.bullet_list')"
    :active="editor.isActive('bulletList')"
    @click="editor.chain().focus().toggleBulletList().run()"
  />
  <UiToolbarButton
    icon="i-iconoven-list-numbered"
    :label="$t('editor.ordered_list')"
    :active="editor.isActive('orderedList')"
    @click="editor.chain().focus().toggleOrderedList().run()"
  />
  <UiToolbarButton
    icon="i-iconoven-list-check"
    :label="$t('editor.check_list')"
    :active="editor.isActive('taskList')"
    @click="editor.chain().focus().toggleTaskList().run()"
  />
  <UiToolbarButton
    icon="i-iconoven-code"
    :label="$t('editor.code_block')"
    :active="editor.isActive('codeBlock')"
    @click="editor.chain().focus().toggleCodeBlock().run()"
  />
  <USeparator orientation="vertical" position="center" class="mx-2 h-8 self-center" />
  <UiToolbarButton
    icon="i-iconoven-heading-1"
    :label="$t('editor.headings.h1')"
    :active="editor.isActive('heading', { level: 1 })"
    @click="editor.chain().focus().toggleHeading({ level: 1 }).run()"
  />
  <UiToolbarButton
    icon="i-iconoven-heading-2"
    :label="$t('editor.headings.h2')"
    :active="editor.isActive('heading', { level: 2 })"
    @click="editor.chain().focus().toggleHeading({ level: 2 }).run()"
  />
  <UiToolbarButton
    icon="i-iconoven-heading-3"
    :label="$t('editor.headings.h3')"
    :active="editor.isActive('heading', { level: 3 })"
    @click="editor.chain().focus().toggleHeading({ level: 3 }).run()"
  />
  <UiToolbarButton
    icon="i-iconoven-clear-format"
    :label="$t('editor.normal_text')"
    :active="editor.isActive('paragraph')"
    @click="editor.chain().focus().setParagraph().run()"
  />
</template>
