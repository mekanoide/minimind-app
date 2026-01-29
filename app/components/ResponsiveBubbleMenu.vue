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
  </Teleport>
  <MobileBubbleContainer
    v-if="isTextSelected && !isDesktop"
    class="overflow-y-auto"
    @close="handleDeselectText"
  >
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
  </MobileBubbleContainer>
</template>

<style scoped></style>
