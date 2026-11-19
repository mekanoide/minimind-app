<script lang="ts" setup>
const emit = defineEmits<{
  (e: "close"): void;
}>();

/* Not destructured, so a `title` that arrives after mount still renders. */
const props = withDefaults(
  defineProps<{
    title?: string;
    dismissible?: boolean;
  }>(),
  { dismissible: true },
);

const sheet = useTemplateRef<HTMLDialogElement>("sheet");
const body = useTemplateRef<HTMLElement>("body");
const titleId = useId();

const toolbarBottom = ref(0);

/* The parent mounts this only while it is open, so a modal is opened once, on
   mount. `showModal()` supplies what the old panel hand-rolled: top layer,
   focus trap, inertness for the rest of the document, Escape, and focus
   restoration to the trigger. The panel is removed (not closed) on unmount, so
   only the entry animation runs — there is no leave state to transition. */
onMounted(() => {
  sheet.value?.showModal();
  body.value?.focus({ preventScroll: true });
});

/* Escape never closes the element natively: the parent owns `dismissible`, and
   a blocking sheet has to stay put. `close()` runs first so the UA returns
   focus to the trigger before the parent tears the element down. */
function requestClose() {
  if (!props.dismissible) return;
  sheet.value?.close();
  emit("close");
}

/* The parent unmounts the sheet on its own for in-sheet actions (a confirm
   button, a submit), so the focus restoration cannot hang off `requestClose`
   alone. */
onBeforeUnmount(() => {
  sheet.value?.close();
});

/* A modal dialog's box stops at its own edges, so a click that lands on the
   backdrop targets the element itself. Padding lives on the inner wrapper,
   which keeps clicks inside the sheet from reaching this handler. */
function handleBackdropClick(event: MouseEvent) {
  if (event.target !== sheet.value) return;
  requestClose();
}

onMounted(() => {
  if (window.visualViewport) {
    const updatePosition = () => {
      if (!window.visualViewport) return;
      const viewport = window.visualViewport;
      const offsetBottom = window.innerHeight - viewport.height - viewport.offsetTop;
      toolbarBottom.value = offsetBottom;
    };

    window.visualViewport.addEventListener("resize", updatePosition);
    window.visualViewport.addEventListener("scroll", updatePosition);

    updatePosition();

    onBeforeUnmount(() => {
      window.visualViewport?.removeEventListener("resize", updatePosition);
      window.visualViewport?.removeEventListener("scroll", updatePosition);
    });
  }
});
</script>

<template>
  <dialog
    ref="sheet"
    class="sheet shadow-lg rounded-t-3xl fixed! left-0 right-0 bg-elevated/80 backdrop-blur-xl"
    :style="{ '--sheet-bottom': `${toolbarBottom}px` }"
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
.sheet {
  /* The UA dialog is centered with `inset-block: 0` and `margin: auto`; the
     sheet is pinned to the bottom edge instead, above the soft keyboard. */
  inset-block-start: auto;
  bottom: var(--sheet-bottom, 0px);
  margin: 0;
  border: 0;
  color: inherit;
  max-height: 85dvh;
  overflow-y: auto;
  opacity: 1;
  translate: 0 0;
  /* Only compositor properties: `all` also animated background, shadow and
     padding, which forced a layout pass on every frame of the slide. */
  transition:
    opacity 240ms ease-out,
    translate 240ms ease-out;

  @starting-style {
    opacity: 0;
    translate: 0 100%;
  }
}

.sheet::backdrop {
  background: light-dark(
    color-mix(in oklab, var(--ui-color-neutral-200) 20%, transparent),
    color-mix(in oklab, var(--ui-color-neutral-900) 20%, transparent)
  );
}

/* The sheet owns its own transition and the scoped selector outranks the global
   reduced-motion rules, so the fade has to be restated here. */
@media (prefers-reduced-motion: reduce) {
  .sheet {
    transition-property: opacity;
  }
}
</style>
