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
  <section
    role="toolbar"
    :aria-label="t('editor.table.menu')"
    class="mt-2 mx-auto flex max-w-full items-center gap-1 overflow-x-auto rounded-3xl border border-default p-1"
  >
    <template v-if="canAlign">
      <ToolbarButton
        icon="i-coolicons:align-left"
        variant="ghost"
        active-class="bg-primary/10 text-primary!"
        :active="alignment === 'left'"
        :aria-pressed="alignment === 'left'"
        :label="t('editor.table.align_left')"
        :title="t('editor.table.align_left')"
        @click="setColumnAlignment(editor, 'left')"
      />
      <ToolbarButton
        icon="i-coolicons:align-center-horizontal"
        variant="ghost"
        active-class="bg-primary/10 text-primary!"
        :active="alignment === 'center'"
        :aria-pressed="alignment === 'center'"
        :label="t('editor.table.align_center')"
        :title="t('editor.table.align_center')"
        @click="setColumnAlignment(editor, 'center')"
      />
      <ToolbarButton
        icon="i-coolicons:align-right"
        variant="ghost"
        active-class="bg-primary/10 text-primary!"
        :active="alignment === 'right'"
        :aria-pressed="alignment === 'right'"
        :label="t('editor.table.align_right')"
        :title="t('editor.table.align_right')"
        @click="setColumnAlignment(editor, 'right')"
      />
      <USeparator orientation="vertical" position="center" class="mx-2 h-8 self-center" />
    </template>
    <ToolbarButton
      icon="i-coolicons:row-plus"
      :label="t('editor.table.add_row')"
      :title="t('editor.table.add_row')"
      :active="false"
      @click="editor.chain().focus().addRowAfter().run()"
    />
    <ToolbarButton
      icon="i-coolicons:column-plus"
      :label="t('editor.table.add_column')"
      :title="t('editor.table.add_column')"
      :active="false"
      @click="editor.chain().focus().addColumnAfter().run()"
    />
    <USeparator orientation="vertical" position="center" class="mx-2 h-8 self-center" />
    <ToolbarButton
      icon="i-coolicons:row-minus"
      :label="t('editor.table.delete_row')"
      :title="t('editor.table.delete_row')"
      :active="false"
      @click="editor.chain().focus().deleteRow().run()"
    />
    <ToolbarButton
      icon="i-coolicons:column-minus"
      :label="t('editor.table.delete_column')"
      :title="t('editor.table.delete_column')"
      :active="false"
      @click="editor.chain().focus().deleteColumn().run()"
    />
    <USeparator orientation="vertical" position="center" class="mx-2 h-8 self-center" />
    <ToolbarButton
      icon="i-coolicons:trash"
      :label="t('editor.table.delete')"
      :title="t('editor.table.delete')"
      :active="false"
      @click="editor.chain().focus().deleteTable().run()"
    />
  </section>
</template>
