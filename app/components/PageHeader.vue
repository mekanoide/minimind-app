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
  <div>
    <header
      class="fixed left-2 right-2 top-2 z-30 rounded-3xl duration-100 transition-all bg-primary text-inverted px-4 flex justify-between items-center gap-2 h-16"
      :class="isShowingHeader ? 'translate-y-0' : 'fixed -translate-y-20'"
    >
      <slot name="left" />
      <div class="flex justify-center">
        <slot name="center" />
      </div>
      <slot name="right" />
    </header>
    <div :class="isShowingHeader ? 'top-20' : 'top-0'">
      <slot name="subheader" />
    </div>
  </div>
</template>
