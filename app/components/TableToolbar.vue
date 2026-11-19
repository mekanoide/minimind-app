<script setup lang="ts">
import type { Editor } from '@tiptap/vue-3'

const { editor } = defineProps<{ editor: Editor }>()
</script>

<template>
  <div class="flex flex-nowrap items-center gap-1">
    <template v-if="editor.isActive('table')">
      <UButton
        icon="i-mingcute-rows-3-line"
        :label="$t('editor.table.add_row')"
        :title="$t('editor.table.add_row')"
        variant="ghost"
        size="sm"
        class="text-default hover:bg-primary/10 hover:text-primary"
        @click="editor.chain().focus().addRowAfter().run()"
      />
      <UButton
        icon="i-mingcute-columns-3-line"
        :label="$t('editor.table.add_column')"
        :title="$t('editor.table.add_column')"
        variant="ghost"
        size="sm"
        class="text-default hover:bg-primary/10 hover:text-primary"
        @click="editor.chain().focus().addColumnAfter().run()"
      />
      <div
        role="separator"
        aria-orientation="vertical"
        class="mx-1 h-5 border-r border-neutral-900/10 dark:border-neutral-100/10"
      />
      <UButton
        icon="i-mingcute-list-minus-line"
        :label="$t('editor.table.delete_row')"
        :title="$t('editor.table.delete_row')"
        variant="ghost"
        size="sm"
        class="text-default hover:bg-primary/10 hover:text-primary"
        @click="editor.chain().focus().deleteRow().run()"
      />
      <UButton
        icon="i-mingcute-delete-3-line"
        :label="$t('editor.table.delete_column')"
        :title="$t('editor.table.delete_column')"
        variant="ghost"
        size="sm"
        class="text-default hover:bg-primary/10 hover:text-primary"
        @click="editor.chain().focus().deleteColumn().run()"
      />
      <UButton
        icon="i-mingcute-grid-2x2-x-line"
        :label="$t('editor.table.delete')"
        :title="$t('editor.table.delete')"
        variant="ghost"
        size="sm"
        class="text-default hover:bg-primary/10 hover:text-primary"
        @click="editor.chain().focus().deleteTable().run()"
      />
    </template>
    <UButton
      v-else
      icon="i-mingcute-table-3-line"
      :label="$t('editor.insert_table')"
      :title="$t('editor.insert_table')"
      variant="ghost"
      size="sm"
      class="text-default hover:bg-primary/10 hover:text-primary"
      @click="editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()"
    />
  </div>
</template>
