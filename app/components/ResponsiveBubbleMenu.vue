<script lang="ts" setup>
import { BubbleMenu } from '@tiptap/vue-3/menus'
import type { Editor } from '@tiptap/vue-3'
import { useBreakpoints, breakpointsTailwind } from '@vueuse/core'

const { editor } = defineProps<{
  editor: Editor
  teleportTarget: HTMLElement | null
}>()

const breakpoints = useBreakpoints(breakpointsTailwind)
const isDesktop = breakpoints.greaterOrEqual('md')

const isTextSelected = computed(() => !editor.state.selection.empty)

function handleDeselectText() {
  editor.commands.setTextSelection(editor.state.selection.to)
}
</script>

<template>
  <Teleport :to="teleportTarget">
    <BubbleMenu
      v-show="isDesktop"
      :editor="editor"
      class="flex gap-1 items-stretch bg-elevated/60 backdrop-blur-xl rounded-3xl p-2 shadow-2xl z-10"
      :options="{ placement: 'bottom' }"
    >
      <ToolbarButton
        icon="i-tabler-bold"
        :label="$t('editor.bold')"
        :active="editor.isActive('bold')"
        @click="editor.chain().focus().toggleBold().run()"
      />
      <ToolbarButton
        icon="i-tabler-italic"
        :label="$t('editor.italic')"
        :active="editor.isActive('italic')"
        @click="editor.chain().focus().toggleItalic().run()"
      />
      <ToolbarButton
        icon="i-tabler-underline"
        :label="$t('editor.underline')"
        :active="editor.isActive('underline')"
        @click="editor.chain().focus().toggleUnderline().run()"
      />
      <ToolbarButton
        icon="i-tabler-strikethrough"
        :label="$t('editor.strikethrough')"
        :active="editor.isActive('strike')"
        @click="editor.chain().focus().toggleStrike().run()"
      />
      <div
        role="separator"
        class="mx-2 border-r border-neutral-900/10 dark:border-neutral-100/10"
      />
      <ToolbarButton
        icon="i-tabler-list"
        :label="$t('editor.bullet_list')"
        :active="editor.isActive('bulletList')"
        @click="editor.chain().focus().toggleBulletList().run()"
      />
      <ToolbarButton
        icon="i-tabler-list-numbers"
        :label="$t('editor.ordered_list')"
        :active="editor.isActive('orderedList')"
        @click="editor.chain().focus().toggleOrderedList().run()"
      />
      <ToolbarButton
        icon="i-tabler-list-check"
        :label="$t('editor.check_list')"
        :active="editor.isActive('taskList')"
        @click="editor.chain().focus().toggleTaskList().run()"
      />
      <ToolbarButton
        icon="i-tabler-code"
        :label="$t('editor.code_block')"
        :active="editor.isActive('codeBlock')"
        @click="editor.chain().focus().toggleCodeBlock().run()"
      />
      <div
        role="separator"
        class="mx-2 border-r border-neutral-900/10 dark:border-neutral-100/10"
      />
      <ToolbarButton
        icon="i-mingcute-heading-1-fill"
        :label="$t('editor.headings.h1')"
        :active="editor.isActive('heading', { level: 1 })"
        @click="editor.chain().focus().toggleHeading({ level: 1 }).run()"
      />
      <ToolbarButton
        icon="i-mingcute-heading-2-fill"
        :label="$t('editor.headings.h2')"
        :active="editor.isActive('heading', { level: 2 })"
        @click="editor.chain().focus().toggleHeading({ level: 2 }).run()"
      />
      <ToolbarButton
        icon="i-mingcute-heading-3-fill"
        :label="$t('editor.headings.h3')"
        :active="editor.isActive('heading', { level: 3 })"
        @click="editor.chain().focus().toggleHeading({ level: 3 }).run()"
      />
      <ToolbarButton
        icon="i-mingcute-text-fill"
        :label="$t('editor.normal_text')"
        :active="editor.isActive('paragraph')"
        @click="editor.chain().focus().setParagraph().run()"
      />
    </BubbleMenu>
  </Teleport>
  <MobileBubbleContainer
    v-if="isTextSelected && !isDesktop"
    class="overflow-y-auto"
    @close="handleDeselectText"
  >
    <ToolbarButton
      icon="i-tabler-bold"
      :label="$t('editor.bold')"
      :active="editor.isActive('bold')"
      @click="editor.chain().focus().toggleBold().run()"
    />
    <ToolbarButton
      icon="i-tabler-italic"
      :label="$t('editor.italic')"
      :active="editor.isActive('italic')"
      @click="editor.chain().focus().toggleItalic().run()"
    />
    <ToolbarButton
      icon="i-tabler-underline"
      :label="$t('editor.underline')"
      :active="editor.isActive('underline')"
      @click="editor.chain().focus().toggleUnderline().run()"
    />
    <ToolbarButton
      icon="i-tabler-strikethrough"
      :label="$t('editor.strikethrough')"
      :active="editor.isActive('strike')"
      @click="editor.chain().focus().toggleStrike().run()"
    />
    <div
      role="separator"
      class="mx-2 border-r border-neutral-900/10 dark:border-neutral-100/10"
    />
    <ToolbarButton
      icon="i-tabler-list"
      :label="$t('editor.bullet_list')"
      :active="editor.isActive('bulletList')"
      @click="editor.chain().focus().toggleBulletList().run()"
    />
    <ToolbarButton
      icon="i-tabler-list-numbers"
      :label="$t('editor.ordered_list')"
      :active="editor.isActive('orderedList')"
      @click="editor.chain().focus().toggleOrderedList().run()"
    />
    <ToolbarButton
      icon="i-tabler-list-check"
      :label="$t('editor.check_list')"
      :active="editor.isActive('taskList')"
      @click="editor.chain().focus().toggleTaskList().run()"
    />
    <ToolbarButton
      icon="i-tabler-code"
      :label="$t('editor.code_block')"
      :active="editor.isActive('codeBlock')"
      @click="editor.chain().focus().toggleCodeBlock().run()"
    />
    <div
      role="separator"
      class="mx-2 border-r border-neutral-900/10 dark:border-neutral-100/10"
    />
    <ToolbarButton
      icon="i-mingcute-heading-1-fill"
      :label="$t('editor.headings.h1')"
      :active="editor.isActive('heading', { level: 1 })"
      @click="editor.chain().focus().toggleHeading({ level: 1 }).run()"
    />
    <ToolbarButton
      icon="i-mingcute-heading-2-fill"
      :label="$t('editor.headings.h2')"
      :active="editor.isActive('heading', { level: 2 })"
      @click="editor.chain().focus().toggleHeading({ level: 2 }).run()"
    />
    <ToolbarButton
      icon="i-mingcute-heading-3-fill"
      :label="$t('editor.headings.h3')"
      :active="editor.isActive('heading', { level: 3 })"
      @click="editor.chain().focus().toggleHeading({ level: 3 }).run()"
    />
    <ToolbarButton
      icon="i-mingcute-text-fill"
      :label="$t('editor.normal_text')"
      :active="editor.isActive('paragraph')"
      @click="editor.chain().focus().setParagraph().run()"
    />
  </MobileBubbleContainer>
</template>

<style scoped></style>
