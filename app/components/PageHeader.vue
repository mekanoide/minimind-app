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
    class="fixed left-2 right-2 top-2 z-30 rounded-3xl duration-200 transition-all bg-[var(--ui-primary)] dark:text-inverted px-4 flex justify-between items-center gap-2 h-16 shadow-2xl"
    :class="isShowingHeader ? 'translate-y-0' : '-translate-y-20'">
    <slot />
  </header>
</template>
