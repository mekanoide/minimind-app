<script setup lang="ts">
import { getCurrentInstance } from 'vue'
import type { Editor } from '@tiptap/vue-3'
import { setColumnAlignment } from '../../utils/editor/table-alignment'
import type { TableAlign } from '../../utils/editor/table-alignment'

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
    class="mt-2 mx-auto flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-default p-1"
  >
    <template v-if="canAlign">
      <UiToolbarButton
        icon="i-iconoven-align-left"
        variant="ghost"
        active-class="bg-primary-bg/10 text-primary!"
        :active="alignment === 'left'"
        :aria-pressed="alignment === 'left'"
        :label="t('editor.table.align_left')"
        :title="t('editor.table.align_left')"
        @click="setColumnAlignment(editor, 'left')"
      />
      <UiToolbarButton
        icon="i-iconoven-align-center"
        variant="ghost"
        active-class="bg-primary-bg/10 text-primary!"
        :active="alignment === 'center'"
        :aria-pressed="alignment === 'center'"
        :label="t('editor.table.align_center')"
        :title="t('editor.table.align_center')"
        @click="setColumnAlignment(editor, 'center')"
      />
      <UiToolbarButton
        icon="i-iconoven-align-right"
        variant="ghost"
        active-class="bg-primary-bg/10 text-primary!"
        :active="alignment === 'right'"
        :aria-pressed="alignment === 'right'"
        :label="t('editor.table.align_right')"
        :title="t('editor.table.align_right')"
        @click="setColumnAlignment(editor, 'right')"
      />
      <USeparator orientation="vertical" position="center" class="mx-2 h-8 self-center" />
    </template>
    <UiToolbarButton
      icon="i-iconoven-insert-row"
      :label="t('editor.table.add_row')"
      :title="t('editor.table.add_row')"
      :active="false"
      @click="editor.chain().focus().addRowAfter().run()"
    />
    <UiToolbarButton
      icon="i-iconoven-insert-column"
      :label="t('editor.table.add_column')"
      :title="t('editor.table.add_column')"
      :active="false"
      @click="editor.chain().focus().addColumnAfter().run()"
    />
    <USeparator orientation="vertical" position="center" class="mx-2 h-8 self-center" />
    <UiToolbarButton
      icon="i-iconoven-delete-forward"
      :label="t('editor.table.delete_row')"
      :title="t('editor.table.delete_row')"
      :active="false"
      @click="editor.chain().focus().deleteRow().run()"
    />
    <UiToolbarButton
      icon="i-iconoven-trash-x"
      :label="t('editor.table.delete_column')"
      :title="t('editor.table.delete_column')"
      :active="false"
      @click="editor.chain().focus().deleteColumn().run()"
    />
    <USeparator orientation="vertical" position="center" class="mx-2 h-8 self-center" />
    <UiToolbarButton
      icon="i-iconoven-trash"
      :label="t('editor.table.delete')"
      :title="t('editor.table.delete')"
      :active="false"
      @click="editor.chain().focus().deleteTable().run()"
    />
  </section>
</template>
