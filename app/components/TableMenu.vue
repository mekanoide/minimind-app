<script setup lang="ts">
import { getCurrentInstance, h } from 'vue'
import type { FunctionalComponent } from 'vue'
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

const ICONS = {
  rowPlus:
    'M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Zm5 11h6m-3-3v6',
  columnPlus:
    'M4 6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Zm10 6h6m-3-3v6',
  alignLeft:
    'M8 6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2Zm0 10a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2ZM4 3v18',
  alignCenter:
    'M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Zm2 10a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2Zm6-13v18',
  alignRight:
    'M4 6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Zm4 10a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2ZM20 3v18',
  rowMinus:
    'M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Zm5 11h6',
  columnMinus:
    'M4 6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Zm10 6h6',
  tableMinus:
    'M12 4h6a2 2 0 0 1 2 2v3M9 20H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h6M4 9h16M4 15h5m3-11v5m1 7h8'
} as const

type IconName = keyof typeof ICONS

const MenuIcon: FunctionalComponent<{ path: string }> = (props) =>
  h(
    'svg',
    {
      viewBox: '0 0 24 24',
      width: 20,
      height: 20,
      'aria-hidden': 'true',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'stroke-width': 2
    },
    [h('path', { d: props.path })]
  )
</script>

<template>
  <div
    class="table-menu"
    contenteditable="false"
    role="toolbar"
    :aria-label="t('editor.table.menu')"
  >
    <button
      type="button"
      class="table-menu__button"
      :aria-label="t('editor.table.add_row')"
      :title="t('editor.table.add_row')"
      @mousedown.prevent
      @click="editor.chain().focus().addRowAfter().run()"
    >
      <MenuIcon :path="ICONS.rowPlus" />
    </button>
    <button
      type="button"
      class="table-menu__button"
      :aria-label="t('editor.table.add_column')"
      :title="t('editor.table.add_column')"
      @mousedown.prevent
      @click="editor.chain().focus().addColumnAfter().run()"
    >
      <MenuIcon :path="ICONS.columnPlus" />
    </button>

    <template v-if="canAlign">
      <span class="table-menu__separator" role="separator" aria-orientation="vertical" />
      <button
        type="button"
        class="table-menu__button"
        :aria-label="t('editor.table.align_left')"
        :title="t('editor.table.align_left')"
        :aria-pressed="alignment === 'left'"
        @mousedown.prevent
        @click="setColumnAlignment(editor, 'left')"
      >
        <MenuIcon :path="ICONS.alignLeft" />
      </button>
      <button
        type="button"
        class="table-menu__button"
        :aria-label="t('editor.table.align_center')"
        :title="t('editor.table.align_center')"
        :aria-pressed="alignment === 'center'"
        @mousedown.prevent
        @click="setColumnAlignment(editor, 'center')"
      >
        <MenuIcon :path="ICONS.alignCenter" />
      </button>
      <button
        type="button"
        class="table-menu__button"
        :aria-label="t('editor.table.align_right')"
        :title="t('editor.table.align_right')"
        :aria-pressed="alignment === 'right'"
        @mousedown.prevent
        @click="setColumnAlignment(editor, 'right')"
      >
        <MenuIcon :path="ICONS.alignRight" />
      </button>
    </template>

    <span class="table-menu__separator" role="separator" aria-orientation="vertical" />
    <button
      type="button"
      class="table-menu__button"
      :aria-label="t('editor.table.delete_row')"
      :title="t('editor.table.delete_row')"
      @mousedown.prevent
      @click="editor.chain().focus().deleteRow().run()"
    >
      <MenuIcon :path="ICONS.rowMinus" />
    </button>
    <button
      type="button"
      class="table-menu__button"
      :aria-label="t('editor.table.delete_column')"
      :title="t('editor.table.delete_column')"
      @mousedown.prevent
      @click="editor.chain().focus().deleteColumn().run()"
    >
      <MenuIcon :path="ICONS.columnMinus" />
    </button>
    <button
      type="button"
      class="table-menu__button"
      :aria-label="t('editor.table.delete')"
      :title="t('editor.table.delete')"
      @mousedown.prevent
      @click="editor.chain().focus().deleteTable().run()"
    >
      <MenuIcon :path="ICONS.tableMinus" />
    </button>
  </div>
</template>
