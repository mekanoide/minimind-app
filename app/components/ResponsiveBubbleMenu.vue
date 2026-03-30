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

// Link dialog state
const linkDialogOpen = ref(false)
const linkText = ref('')
const linkUrl = ref('')
const savedSelection = ref<{ from: number; to: number } | null>(null)
const originalText = ref('')

/** Whether the current selection already has a link applied */
const isEditingLink = computed(() => editor.isActive('link'))

/**
 * Opens the link dialog, pre-lineing text and URL from the current selection.
 * Saves the editor selection so it can be restored after the dialog closes.
 */
function handleOpenLinkDialog(): void {
  const { from, to } = editor.state.selection
  savedSelection.value = { from, to }

  const selectedText = editor.state.doc.textBetween(from, to, ' ')
  linkText.value = selectedText
  originalText.value = selectedText

  const existingHref = editor.getAttributes('link').href as string | undefined
  linkUrl.value = existingHref ?? ''

  linkDialogOpen.value = true
}

/**
 * Applies the link to the saved selection.
 * If the text was changed, replaces the selection content.
 */
function handleApplyLink(): void {
  if (!savedSelection.value || !linkUrl.value.trim()) return

  const { from, to } = savedSelection.value

  if (linkText.value !== originalText.value) {
    // Text changed: replace selection with new text + link mark
    editor
      .chain()
      .focus()
      .setTextSelection({ from, to })
      .deleteSelection()
      .insertContent({
        type: 'text',
        marks: [{ type: 'link', attrs: { href: linkUrl.value } }],
        text: linkText.value
      })
      .run()
  } else {
    // Only URL changed: apply link to existing text
    editor
      .chain()
      .focus()
      .setTextSelection({ from, to })
      .setLink({ href: linkUrl.value })
      .run()
  }

  linkDialogOpen.value = false
}

/**
 * Removes the link from the saved selection, keeping the text intact.
 */
function handleRemoveLink(): void {
  if (!savedSelection.value) return

  const { from, to } = savedSelection.value
  editor.chain().focus().setTextSelection({ from, to }).unsetLink().run()

  linkDialogOpen.value = false
}
</script>

<template>
  <Teleport :to="teleportTarget">
    <BubbleMenu
      v-show="isDesktop"
      :editor="editor"
      class="flex gap-1 items-stretch bg-elevated/60 backdrop-blur-xl rounded-3xl p-2 shadow-lg z-10"
      :options="{ placement: 'bottom' }"
    >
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
        @click="handleOpenLinkDialog"
      />
      <div
        role="separator"
        class="mx-2 border-r border-neutral-900/10 dark:border-neutral-100/10"
      />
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
      <div
        role="separator"
        class="mx-2 border-r border-neutral-900/10 dark:border-neutral-100/10"
      />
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
        icon="i-mingcute-text-line"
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
      @click="handleOpenLinkDialog"
    />
    <div
      role="separator"
      class="mx-2 border-r border-neutral-900/10 dark:border-neutral-100/10"
    />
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
    <div
      role="separator"
      class="mx-2 border-r border-neutral-900/10 dark:border-neutral-100/10"
    />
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
      icon="i-mingcute-text-line"
      :label="$t('editor.normal_text')"
      :active="editor.isActive('paragraph')"
      @click="editor.chain().focus().setParagraph().run()"
    />
  </MobileBubbleContainer>
  <ResponsiveDialog v-model="linkDialogOpen" :title="$t('editor.link')">
    <form class="grid gap-3" @submit.prevent="handleApplyLink">
      <UFormField :label="$t('editor.link_text')">
        <UInput
          v-model="linkText"
          :placeholder="$t('editor.link_text')"
          size="xl"
          class="w-full"
        />
      </UFormField>
      <UFormField :label="$t('editor.link_url')">
        <UInput
          v-model="linkUrl"
          type="url"
          size="xl"
          class="w-full"
          :placeholder="$t('editor.link_url')"
        />
      </UFormField>
      <div class="flex gap-2">
        <UButton
          type="submit"
          color="primary"
          size="xl"
          :disabled="!linkUrl.trim()"
        >
          {{ $t('editor.link_apply') }}
        </UButton>
        <UButton
          v-if="isEditingLink"
          variant="outline"
          color="neutral"
          size="xl"
          @click="handleRemoveLink"
        >
          {{ $t('editor.link_remove') }}
        </UButton>
      </div>
    </form>
  </ResponsiveDialog>
</template>

<style scoped></style>
