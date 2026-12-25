<script lang="ts" setup>
const emit = defineEmits<{
  (e: 'close'): void
}>()

const toolbarBottom = useVisualViewportBottom()
const container = useTemplateRef<HTMLElement>('container')
</script>

<template>
  <div class="fixed inset-0 bg-transparent" @click.stop="emit('close')" />
  <Transition name="slide" appear>
    <section
      ref="container"
      role="dialog"
      aria-modal="true"
      :aria-label="$t('editor.formatting')"
      class="shadow-lg rounded-t-3xl fixed left-0 right-0 z-30 p-2 bg-default/80 backdrop-blur-xl overflow-x-auto flex gap-1 items-center"
      :style="{ bottom: `calc(${toolbarBottom}px)` }"
      @keydown.esc.stop.prevent="emit('close')"
    >
      <slot @click.stop />
    </section>
  </Transition>
</template>

<style scoped>
.slide-enter-active,
.slide-leave-active {
  transition: all 240ms ease;
}

.slide-enter-from,
.slide-leave-to {
  translate: 0 100%;
}

.slide-enter-to,
.slide-leave-from {
  translate: 0 0;
}
</style>
