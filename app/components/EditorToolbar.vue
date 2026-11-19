<script lang="ts" setup>
import type { Editor } from '@tiptap/vue-3'

defineProps<{ editor: Editor }>()

const emit = defineEmits<{
  (e: 'open-link-dialog'): void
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
  <div role="separator" class="mx-2 border-r border-neutral-900/10 dark:border-neutral-100/10" />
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
  <div role="separator" class="mx-2 border-r border-neutral-900/10 dark:border-neutral-100/10" />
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
  <template v-if="editor.isEditable && editor.isActive('table')">
    <div role="separator" class="mx-2 border-r border-neutral-900/10 dark:border-neutral-100/10" />
    <ToolbarButton
      icon="i-mingcute-rows-3-line"
      :label="$t('editor.table.add_row')"
      :active="false"
      @click="editor.chain().focus().addRowAfter().run()"
    />
    <ToolbarButton
      icon="i-mingcute-columns-3-line"
      :label="$t('editor.table.add_column')"
      :active="false"
      @click="editor.chain().focus().addColumnAfter().run()"
    />
    <div role="separator" class="mx-2 border-r border-neutral-900/10 dark:border-neutral-100/10" />
    <ToolbarButton
      icon="i-mingcute-delete-2-line"
      :label="$t('editor.table.delete_row')"
      :active="false"
      @click="editor.chain().focus().deleteRow().run()"
    />
    <ToolbarButton
      icon="i-mingcute-delete-3-line"
      :label="$t('editor.table.delete_column')"
      :active="false"
      @click="editor.chain().focus().deleteColumn().run()"
    />
    <ToolbarButton
      icon="i-mingcute-delete-line"
      :label="$t('editor.table.delete')"
      :active="false"
      @click="editor.chain().focus().deleteTable().run()"
    />
  </template>
</template>
