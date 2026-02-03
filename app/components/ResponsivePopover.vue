<script setup lang="ts">
import { useBreakpoints, breakpointsTailwind } from '@vueuse/core'
import { cloneVNode } from 'vue'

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
    <span @click="handleToggle">
      <slot />
    </span>
    <StickyContainer
      v-if="open"
      v-model:open="open"
      side="bottom"
      dismissable
      @close="handleClose"
    >
      <slot name="content" />
    </StickyContainer>
  </div>
</template>
