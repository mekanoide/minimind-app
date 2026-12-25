<script setup lang="ts">
import { FloatingMenu } from '@tiptap/vue-3/menus'
import type { Editor } from '@tiptap/vue-3'
import { PluginKey } from '@tiptap/pm/state'
import { shouldShowInsertMenu } from '../../utils/editor/insertMenu'

const props = defineProps<{ editor: Editor }>()

const emit = defineEmits<{
  'insert-math': []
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

function closeMenu(restoreFocus = false): void {
  if (!isMenuOpen.value) return
  isMenuOpen.value = false
  if (restoreFocus) {
    void nextTick(() => {
      menuWrapper.value?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true })
    })
  }
}

const menuWrapper = useTemplateRef<HTMLElement>('menuWrapper')

/**
 * Outside clicks collapse the toolbar, as the BubbleMenu does. Pointerdown runs
 * on capture, before focus moves, so the menu does not linger when the click
 * lands on another control.
 */
function handleOutsidePointerDown(event: PointerEvent): void {
  if (!isMenuOpen.value) return
  const target = event.target
  if (target instanceof Node && menuWrapper.value?.contains(target)) return
  closeMenu()
}

watch(isMenuOpen, (open) => {
  if (open) {
    document.addEventListener('pointerdown', handleOutsidePointerDown, true)
    return
  }
  document.removeEventListener('pointerdown', handleOutsidePointerDown, true)
})

/** Keeps the floating element centred on the line while it grows and shrinks. */
function reposition(): void {
  if (!isMenuOpen.value || props.editor.isDestroyed) return
  props.editor.commands.setMeta(pluginKey, 'updatePosition')
}

function openMenu(): void {
  isMenuOpen.value = true
  // The wrapper only changes size after the next frame: reposition once the new
  // toolbar has been laid out, move focus into it, and settle its width.
  void nextTick(() => {
    reposition()
    menuWrapper.value?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true })
  })
}

onMounted(() => {
  props.editor.on('update', closeMenu)
  props.editor.on('selectionUpdate', closeMenu)
})

onBeforeUnmount(() => {
  props.editor.off('update', closeMenu)
  props.editor.off('selectionUpdate', closeMenu)
  document.removeEventListener('pointerdown', handleOutsidePointerDown, true)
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
      ref="menuWrapper"
      class="menu-wrapper flex flex-row justify-center items-center gap-1 bg-default rounded-xl ring ring-default shadow-md"
      :class="isMenuOpen ? 'is-open' : ''"
      @transitionend="reposition"
    >
      <UButton
        v-if="!isMenuOpen"
        icon="i-iconoven-plus"
        :aria-label="$t('editor.insert_block')"
        :aria-expanded="isMenuOpen"
        aria-haspopup="true"
        variant="outline"
        color="neutral"
        size="lg"
        @mousedown.prevent
        @click="openMenu"
      />
      <div
        v-else
        role="toolbar"
        :aria-label="$t('editor.insert_block')"
        class="overflow-x-auto flex"
        @keydown.esc.stop.prevent="closeMenu(true)"
      >
        <section class="flex gap-1">
          <UiToolbarButton
            icon="i-iconoven-heading-1"
            :label="$t('editor.headings.h1')"
            :active="editor.isActive('heading', { level: 1 })"
            @click="editor.chain().focus().toggleHeading({ level: 1 }).run()"
          />
          <UiToolbarButton
            icon="i-iconoven-heading-2"
            :label="$t('editor.headings.h2')"
            :active="editor.isActive('heading', { level: 2 })"
            @click="editor.chain().focus().toggleHeading({ level: 2 }).run()"
          />
          <UiToolbarButton
            icon="i-iconoven-heading-3"
            :label="$t('editor.headings.h3')"
            :active="editor.isActive('heading', { level: 3 })"
            @click="editor.chain().focus().toggleHeading({ level: 3 }).run()"
          />
        </section>
        <USeparator orientation="vertical" class="mx-2 h-8" />
        <section class="flex gap-1">
          <UiToolbarButton
            icon="i-iconoven-list-bullet"
            :label="$t('editor.bullet_list')"
            :active="editor.isActive('bulletList')"
            @click="editor.chain().focus().toggleBulletList().run()"
          />
          <UiToolbarButton
            icon="i-iconoven-list-numbered"
            :label="$t('editor.ordered_list')"
            :active="editor.isActive('orderedList')"
            @click="editor.chain().focus().toggleOrderedList().run()"
          />
          <UiToolbarButton
            icon="i-iconoven-task-check"
            :label="$t('editor.check_list')"
            :active="editor.isActive('taskList')"
            @click="editor.chain().focus().toggleTaskList().run()"
          />
        </section>
        <USeparator orientation="vertical" class="mx-2 h-8" />
        <section class="flex gap-1">
          <UiToolbarButton
            icon="i-iconoven-code"
            :label="$t('editor.code_block')"
            :active="editor.isActive('codeBlock')"
            @click="editor.chain().focus().toggleCodeBlock().run()"
          />
          <UiToolbarButton
            icon="i-iconoven-quote"
            :label="$t('editor.blockquote')"
            :active="editor.isActive('blockquote')"
            @click="editor.chain().focus().toggleBlockquote().run()"
          />
          <UiToolbarButton
            icon="i-iconoven-table"
            :label="$t('editor.insert_table')"
            :active="editor.isActive('table')"
            @click="
              editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
            "
          />
          <UiToolbarButton
            icon="i-iconoven-sigma"
            :label="$t('editor.insert_math')"
            :active="false"
            @click="emit('insert-math')"
          />
        </section>
      </div>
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
