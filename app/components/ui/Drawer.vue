<script lang="ts" setup>
const emit = defineEmits<{
  (e: 'close'): void
}>()

/* Not destructured, so a `title` that arrives after mount still renders. */
const props = withDefaults(
  defineProps<{
    title?: string
    dismissible?: boolean
  }>(),
  { dismissible: true }
)

const drawer = useTemplateRef<HTMLDialogElement>('drawer')
const body = useTemplateRef<HTMLElement>('body')
const titleId = useId()

const keyboardBottom = ref(0)

/* The parent mounts this only while it is open, so a modal is opened once, on
   mount. `showModal()` supplies what the old panel hand-rolled: top layer,
   focus trap, inertness for the rest of the document, Escape, and focus
   restoration to the trigger. The panel is removed (not closed) on unmount, so
   only the entry animation runs — there is no leave state to transition. */
onMounted(() => {
  drawer.value?.showModal()
  body.value?.focus({ preventScroll: true })
})

/* Escape never closes the element natively: the parent owns `dismissible`, and
   a blocking drawer has to stay put. `close()` runs first so the UA returns
   focus to the trigger before the parent tears the element down. */
function requestClose() {
  if (!props.dismissible) return
  drawer.value?.close()
  emit('close')
}

/* The parent unmounts the drawer on its own for in-drawer actions (a confirm
   button, a submit), so the focus restoration cannot hang off `requestClose`
   alone. */
onBeforeUnmount(() => {
  drawer.value?.close()
})

/* A modal dialog's box stops at its own edges, so a click that lands on the
   backdrop targets the element itself. Content inside the drawer never
   reaches this handler. */
function handleBackdropClick(event: MouseEvent) {
  if (event.target !== drawer.value) return
  requestClose()
}

onMounted(() => {
  if (window.visualViewport) {
    const updatePosition = () => {
      if (!window.visualViewport) return
      const viewport = window.visualViewport
      const offsetBottom = window.innerHeight - viewport.height - viewport.offsetTop
      keyboardBottom.value = offsetBottom
    }

    window.visualViewport.addEventListener('resize', updatePosition)
    window.visualViewport.addEventListener('scroll', updatePosition)

    updatePosition()

    onBeforeUnmount(() => {
      window.visualViewport?.removeEventListener('resize', updatePosition)
      window.visualViewport?.removeEventListener('scroll', updatePosition)
    })
  }
})
</script>

<template>
  <dialog
    ref="drawer"
    class="drawer shadow-lg rounded-t-3xl fixed! inset-x-0 bg-elevated/80 backdrop-blur-xl p-4"
    :style="{ '--drawer-bottom': `${keyboardBottom}px` }"
    :aria-labelledby="props.title ? titleId : undefined"
    @cancel.prevent="requestClose"
    @click="handleBackdropClick"
  >
    <div ref="body" tabindex="-1">
      <h2 v-if="props.title" :id="titleId" class="text-lg font-bold">
        {{ props.title }}
      </h2>
      <slot />
    </div>
  </dialog>
</template>

<style scoped>
.drawer {
  /* The UA dialog is `width: fit-content` and `max-width: calc(100% - 6px -
     2em)`, and Preflight zeroes its `margin: auto`. With `inset-x-0` alone it
     shrinks to its content and sticks to the left edge, so both have to be
     overridden to span the viewport. */
  width: 100%;
  max-width: 100%;

  /* The UA dialog is centred with `inset-block: 0` and `margin: auto`; the
     drawer is pinned to the bottom edge instead, above the soft keyboard. */
  inset-block-start: auto;
  inset-block-end: var(--drawer-bottom, 0px);
  max-height: 85dvh;
  overflow-y: auto;
  opacity: 1;
  transition:
    opacity 240ms ease-out,
    translate 240ms ease-out;

  @starting-style {
    opacity: 0;
    translate: 0 100%;
  }
}

.drawer::backdrop {
  background: light-dark(
    color-mix(in oklab, var(--ui-color-neutral-200) 20%, transparent),
    color-mix(in oklab, var(--ui-color-neutral-900) 20%, transparent)
  );
}

/* The drawer owns its own transition and the scoped selector outranks the
   global reduced-motion rules, so the fade has to be restated here. */
@media (prefers-reduced-motion: reduce) {
  .drawer {
    transition-property: opacity;
  }
}
</style>
