<script setup lang="ts">
import type { Editor } from '@tiptap/vue-3'

const { editor } = defineProps<{ editor: Editor }>()
</script>

<template>
  <div class="flex flex-nowrap items-center gap-1">
    <template v-if="editor.isActive('table')">
      <ToolbarButton
        icon="i-coolicons:row-plus"
        :label="$t('editor.table.add_row')"
        :active="false"
        @click="editor.chain().focus().addRowAfter().run()"
      />
      <ToolbarButton
        icon="i-coolicons:column-plus"
        :label="$t('editor.table.add_column')"
        :active="false"
        @click="editor.chain().focus().addColumnAfter().run()"
      />
      <div role="separator" class="mx-2 border-r border-neutral-900/10 dark:border-neutral-100/10" />
      <ToolbarButton
        icon="i-coolicons:row-minus"
        :label="$t('editor.table.delete_row')"
        :active="false"
        @click="editor.chain().focus().deleteRow().run()"
      />
      <ToolbarButton
        icon="i-coolicons:column-minus"
        :label="$t('editor.table.delete_column')"
        :active="false"
        @click="editor.chain().focus().deleteColumn().run()"
      />
      <ToolbarButton
        icon="i-coolicons:table-minus-corner"
        :label="$t('editor.table.delete')"
        :active="false"
        @click="editor.chain().focus().deleteTable().run()"
      />
    </template>
    <ToolbarButton
      v-else
      icon="i-coolicons:table"
      :label="$t('editor.insert_table')"
      :active="false"
      @click="editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()"
    />
  </div>
</template>
