<script setup lang="ts">
import { useBreakpoints, breakpointsTailwind } from '@vueuse/core'

const breakpoints = useBreakpoints(breakpointsTailwind)
const isDesktop = breakpoints.greaterOrEqual('lg')

const open = defineModel<boolean>()

function handleClose() {
  open.value = false
}

function handleToggle() {
  open.value = !open.value
}
</script>

<template>
  <UPopover
    v-if="isDesktop"
    v-model:open="open"
  >
    <slot />
    <template #content>
      <slot name="content" />
    </template>
  </UPopover>
  <div v-else>
    <!-- The slot is always a trigger button, which activates on Enter and
         Space on its own and bubbles the click here; wrapping it in another
         button would nest two interactive elements. -->
    <span @click="handleToggle">
      <slot />
    </span>
    <StickyContainer v-if="open" @close="handleClose">
      <slot name="content" />
    </StickyContainer>
  </div>
</template>
