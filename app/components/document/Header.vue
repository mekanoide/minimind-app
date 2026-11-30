<script setup lang="ts">
import { useScroll } from '@vueuse/core'

const { directions } = useScroll(window, { behavior: 'smooth' })

const isShowingHeader = ref<boolean>(true)

watch(directions, (newValue) => {
  if (newValue.bottom) {
    isShowingHeader.value = false
  }
  if (newValue.top) {
    isShowingHeader.value = true
  }
})
</script>

<template>
  <header
    class="fixed left-1 right-0 top-1 md:top-0 z-30 duration-200 transition-all bg-default/60 backdrop-blur-xl p-4 flex justify-between items-center gap-1"
  >
    <!-- Each slot gets its own group: the slots render bare flex children, so
         while a page's title is still loading `justify-between` would spread
         the remaining buttons across the header and leave one of them in the
         middle until the title appeared and pushed it aside. -->
    <div class="flex items-center gap-1 flex-1 min-w-0">
      <slot name="left" />
    </div>
    <div class="flex items-center justify-end gap-1 shrink-0">
      <slot name="right" />
    </div>
  </header>
</template>
