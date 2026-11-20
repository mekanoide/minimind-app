<script setup lang="ts">
import { getCurrentInstance } from 'vue'
import type { Editor } from '@tiptap/vue-3'
import { setColumnAlignment } from '../utils/editor/table-alignment'
import type { TableAlign } from '../utils/editor/table-alignment'

const { editor, alignment, canAlign } = defineProps<{
  editor: Editor
  alignment: TableAlign | null
  canAlign: boolean
}>()

const instance = getCurrentInstance()
const t = (key: string): string => {
  const translate = instance?.appContext.config.globalProperties.$t as
    | ((key: string) => string)
    | undefined
  return translate ? translate.call(instance?.proxy, key) : key
}
</script>

<template>
  <div
    class="table-menu"
    contenteditable="false"
    role="toolbar"
    :aria-label="t('editor.table.menu')"
  >
    <UButton
      icon="i-coolicons:row-plus"
      size="sm"
      square
      variant="ghost"
      class="text-default hover:bg-primary/10 hover:text-primary"
      :aria-label="t('editor.table.add_row')"
      :title="t('editor.table.add_row')"
      @mousedown.prevent
      @click="editor.chain().focus().addRowAfter().run()"
    />
    <UButton
      icon="i-coolicons:column-plus"
      size="sm"
      square
      variant="ghost"
      class="text-default hover:bg-primary/10 hover:text-primary"
      :aria-label="t('editor.table.add_column')"
      :title="t('editor.table.add_column')"
      @mousedown.prevent
      @click="editor.chain().focus().addColumnAfter().run()"
    />

    <template v-if="canAlign">
      <span class="table-menu__separator" role="separator" aria-orientation="vertical" />
      <UButton
        icon="i-coolicons:align-left"
        size="sm"
        square
        variant="ghost"
        class="text-default hover:bg-primary/10 hover:text-primary"
        active-class="bg-primary/10 text-primary!"
        :active="alignment === 'left'"
        :aria-pressed="alignment === 'left'"
        :aria-label="t('editor.table.align_left')"
        :title="t('editor.table.align_left')"
        @mousedown.prevent
        @click="setColumnAlignment(editor, 'left')"
      />
      <UButton
        icon="i-coolicons:align-center-horizontal"
        size="sm"
        square
        variant="ghost"
        class="text-default hover:bg-primary/10 hover:text-primary"
        active-class="bg-primary/10 text-primary!"
        :active="alignment === 'center'"
        :aria-pressed="alignment === 'center'"
        :aria-label="t('editor.table.align_center')"
        :title="t('editor.table.align_center')"
        @mousedown.prevent
        @click="setColumnAlignment(editor, 'center')"
      />
      <UButton
        icon="i-coolicons:align-right"
        size="sm"
        square
        variant="ghost"
        class="text-default hover:bg-primary/10 hover:text-primary"
        active-class="bg-primary/10 text-primary!"
        :active="alignment === 'right'"
        :aria-pressed="alignment === 'right'"
        :aria-label="t('editor.table.align_right')"
        :title="t('editor.table.align_right')"
        @mousedown.prevent
        @click="setColumnAlignment(editor, 'right')"
      />
    </template>

    <span class="table-menu__separator" role="separator" aria-orientation="vertical" />
    <UButton
      icon="i-coolicons:row-minus"
      size="sm"
      square
      variant="ghost"
      class="text-default hover:bg-primary/10 hover:text-primary"
      :aria-label="t('editor.table.delete_row')"
      :title="t('editor.table.delete_row')"
      @mousedown.prevent
      @click="editor.chain().focus().deleteRow().run()"
    />
    <UButton
      icon="i-coolicons:column-minus"
      size="sm"
      square
      variant="ghost"
      class="text-default hover:bg-primary/10 hover:text-primary"
      :aria-label="t('editor.table.delete_column')"
      :title="t('editor.table.delete_column')"
      @mousedown.prevent
      @click="editor.chain().focus().deleteColumn().run()"
    />
    <UButton
      icon="i-coolicons:table-minus-corner"
      size="sm"
      square
      variant="ghost"
      class="text-default hover:bg-primary/10 hover:text-primary"
      :aria-label="t('editor.table.delete')"
      :title="t('editor.table.delete')"
      @mousedown.prevent
      @click="editor.chain().focus().deleteTable().run()"
    />
  </div>
</template>
