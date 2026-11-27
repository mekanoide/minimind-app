<script lang="ts" setup>
import { BubbleMenu } from '@tiptap/vue-3/menus'
import type { Editor } from '@tiptap/vue-3'
import { useBreakpoints, breakpointsTailwind } from '@vueuse/core'
import { convertSelectionToMath } from '../utils/editor/convertToMath'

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

const linkDialogOpen = ref(false)
const linkText = ref('')
const linkUrl = ref('')
const savedSelection = ref<{ from: number; to: number } | null>(null)
const originalText = ref('')

const isEditingLink = computed(() => editor.isActive('link'))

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

function handleApplyLink(): void {
  if (!savedSelection.value || !linkUrl.value.trim()) return

  const { from, to } = savedSelection.value

  if (linkText.value !== originalText.value) {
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
    editor.chain().focus().setTextSelection({ from, to }).setLink({ href: linkUrl.value }).run()
  }

  linkDialogOpen.value = false
}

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
      class="flex gap-1 items-stretch bg-elevated/60 backdrop-blur-xl rounded-xl p-2 shadow-lg z-10 ring ring-default"
      :options="{ placement: 'bottom' }"
    >
      <EditorToolbar
        :editor="editor"
        @open-link-dialog="handleOpenLinkDialog"
        @convert-math="convertSelectionToMath(editor)"
      />
    </BubbleMenu>
  </Teleport>
  <MobileBubbleContainer
    v-if="isTextSelected && !isDesktop"
    class="overflow-y-auto"
    @close="handleDeselectText"
  >
    <EditorToolbar
      :editor="editor"
      @open-link-dialog="handleOpenLinkDialog"
      @convert-math="convertSelectionToMath(editor)"
    />
  </MobileBubbleContainer>
  <ResponsiveDialog v-model="linkDialogOpen" :title="$t('editor.link')">
    <form class="grid gap-3" @submit.prevent="handleApplyLink">
      <UFormField :label="$t('editor.link_text')">
        <UInput v-model="linkText" :placeholder="$t('editor.link_text')" size="xl" class="w-full" />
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
        <UButton type="submit" color="primary" size="xl" :disabled="!linkUrl.trim()">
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
