<script setup lang="ts">
import { useBreakpoints, breakpointsTailwind } from '@vueuse/core'
import { cloneVNode, useSlots } from 'vue'

const breakpoints = useBreakpoints(breakpointsTailwind)
const isDesktop = breakpoints.greaterOrEqual('lg')

const props = defineProps<{
  /** Accessible name for the mobile drawer that hosts the popover content. */
  label?: string
}>()

const open = defineModel<boolean>()
const slots = useSlots()

function handleClose() {
  open.value = false
}

function handleToggle() {
  open.value = !open.value
}

/**
 * On mobile the trigger is a plain button slot without Reka's trigger wiring,
 * so clone it with the expanded state. Desktop UPopover supplies these itself.
 */
const MobileTrigger = () => {
  const children = slots.default?.() ?? []
  const trigger = children.length === 1 ? children[0] : null
  if (!trigger) return null
  return cloneVNode(trigger, {
    'aria-expanded': open.value,
    'aria-haspopup': 'dialog'
  })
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
      <MobileTrigger />
    </span>
    <UiDrawer v-if="open" :aria-label="props.label" @close="handleClose">
      <slot name="content" />
    </UiDrawer>
  </div>
</template>
