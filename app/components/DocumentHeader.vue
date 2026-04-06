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
    class="fixed left-0 right-0 top-2 z-30 duration-200 transition-all bg-default/80 backdrop-blur-xl p-4 flex justify-between items-center gap-1"
  >
    <slot name="left" />
    <slot name="right" />
  </header>
</template>
