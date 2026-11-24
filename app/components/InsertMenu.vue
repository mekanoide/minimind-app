<script setup lang="ts">
import { FloatingMenu } from '@tiptap/vue-3/menus'
import type { Editor } from '@tiptap/vue-3'
import { PluginKey } from '@tiptap/pm/state'
import { shouldShowInsertMenu } from '../utils/editor/insertMenu'

const props = defineProps<{ editor: Editor }>()

const emit = defineEmits<{
  'insert-math': [kind: 'inline' | 'block']
  'insert-diagram': []
}>()

/**
 * The component's own key, so `setMeta` below reaches the same plugin: the
 * menu's default key is a `PluginKey` instance whose string is generated, and a
 * plain `'floatingMenu'` name never matches it.
 */
const pluginKey = new PluginKey('insertMenu')

const isMenuOpen = ref(false)

/** The button sits where the placeholder starts, so the hint steps aside. */
const PLACEHOLDER_HIDDEN_CLASS = 'insert-menu-visible'

function setPlaceholderHidden(hidden: boolean): void {
  // Reading `editor.view` throws once the view is gone (not mounted yet, or
  // already destroyed), and `isDestroyed` is true in exactly those cases.
  if (props.editor.isDestroyed) return
  props.editor.view.dom.classList.toggle(PLACEHOLDER_HIDDEN_CLASS, hidden)
}

function closeMenu(): void {
  isMenuOpen.value = false
}

/** Keeps the floating element centred on the line while it grows and shrinks. */
function reposition(): void {
  if (!isMenuOpen.value || props.editor.isDestroyed) return
  props.editor.commands.setMeta(pluginKey, 'updatePosition')
}

function openMenu(): void {
  isMenuOpen.value = true
  // The wrapper only changes size after the next frame: reposition once the new
  // toolbar has been laid out, and again when its width settles.
  nextTick(reposition)
}

onMounted(() => {
  props.editor.on('update', closeMenu)
  props.editor.on('selectionUpdate', closeMenu)
})

onBeforeUnmount(() => {
  props.editor.off('update', closeMenu)
  props.editor.off('selectionUpdate', closeMenu)
  setPlaceholderHidden(false)
})
</script>

<template>
  <!--
    No `Teleport`: `FloatingMenu` appends its own element next to the editor
    when it shows, so its wrapper needs no target here. Rendering it in place
    also keeps it independent of the section ref being resolved at mount time.
  -->
  <FloatingMenu
    :editor="editor"
    :plugin-key="pluginKey"
    :should-show="shouldShowInsertMenu"
    class="z-10"
    :options="{
      placement: 'right',
      onShow: () => setPlaceholderHidden(true),
      onHide: () => {
        setPlaceholderHidden(false)
        closeMenu()
      }
    }"
  >
    <div
      class="menu-wrapper flex flex-row flex-wrap justify-center items-center gap-1 bg-default rounded-xl ring-1 ring-neutral-900/10 dark:ring-neutral-100/10 shadow-md"
      :class="isMenuOpen ? 'is-open' : ''"
      @transitionend="reposition"
    >
      <UButton
        v-if="!isMenuOpen"
        icon="i-mingcute-add-line"
        :aria-label="$t('editor.insert_block')"
        aria-haspopup="true"
        variant="outline"
        color="neutral"
        @mousedown.prevent
        @click="openMenu"
      />
      <template v-else>
        <section class="flex gap-1">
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
        </section>
        <div
          role="separator"
          class="hidden md:block border-r border-neutral-900/10 dark:border-neutral-100/10"
        />
        <section class="flex gap-1">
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
        </section>
        <div
          role="separator"
          class="hidden md:block border-r border-neutral-900/10 dark:border-neutral-100/10"
        />
        <section class="flex gap-1">
          <ToolbarButton
            icon="i-mingcute-code-line"
            :label="$t('editor.code_block')"
            :active="editor.isActive('codeBlock')"
            @click="editor.chain().focus().toggleCodeBlock().run()"
          />
          <ToolbarButton
            icon="i-mingcute-quote-left-line"
            :label="$t('editor.blockquote')"
            :active="editor.isActive('blockquote')"
            @click="editor.chain().focus().toggleBlockquote().run()"
          />
          <ToolbarButton
            icon="i-coolicons:table"
            :label="$t('editor.insert_table')"
            :active="editor.isActive('table')"
            @click="
              editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
            "
          />
        </section>
        <div
          role="separator"
          class="hidden md:block border-r border-neutral-900/10 dark:border-neutral-100/10"
        />
        <section class="flex gap-1">
          <ToolbarButton
            icon="i-mingcute-formula-line"
            :label="$t('editor.inline_math')"
            :active="false"
            @click="emit('insert-math', 'inline')"
          />
          <ToolbarButton
            icon="i-mingcute-formula-line"
            :label="$t('editor.block_math')"
            :active="false"
            @click="emit('insert-math', 'block')"
          />
          <ToolbarButton
            icon="i-coolicons:workflow"
            :label="$t('editor.diagram')"
            :active="false"
            @click="emit('insert-diagram')"
          />
        </section>
        <div
          role="separator"
          class="hidden md:block border-r border-neutral-900/10 dark:border-neutral-100/10"
        />
        <ToolbarButton
          icon="i-mingcute-close-line"
          :label="$t('close')"
          :active="false"
          @click="closeMenu"
        />
      </template>
    </div>
  </FloatingMenu>
</template>

<style scoped>
/*
 * `max-width` instead of `width`: the open width depends on the toolbar, and
 * `width: auto` cannot be transitioned.
 */
.menu-wrapper {
  max-width: 2.5rem;
  overflow: hidden;
  transition: max-width 240ms ease;
}

.menu-wrapper.is-open {
  /* Leaves room for the toolbar to start after the caret and still fit on a
     narrow screen; wider viewports never reach this cap. */
  max-width: calc(100vw - 3rem);
}
</style>
