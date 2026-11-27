<script setup lang="ts">
import { useBreakpoints, breakpointsTailwind } from '@vueuse/core'

const breakpoints = useBreakpoints(breakpointsTailwind)
const isDesktop = breakpoints.greaterOrEqual('lg')

/* Not destructured: the dialog stays mounted while `title` arrives later (a
   confirmation opened from anywhere in the app), and a destructured prop is a
   snapshot, so the header would stay empty. `dismissible` also defaults to true
   — an optional boolean prop without a default is cast to `false`, which had
   silently made every dialog ignore clicks on the overlay and Escape. */
const props = withDefaults(
  defineProps<{
    title?: string
    dismissible?: boolean
  }>(),
  { dismissible: true }
)

const open = defineModel<boolean>()

function handleClose() {
  open.value = false
}
</script>

<template>
  <!-- `#body`, not `#content`: overriding the content slot would drop the
       header Nuxt UI renders. No header close button: a dialog closes by
       clicking outside (while `dismissible`) or through its footer actions, so
       a blocking dialog stays put. -->
  <UModal
    v-if="isDesktop"
    v-model:open="open"
    :title="props.title"
    :dismissible="props.dismissible"
    :close="props.dismissible"
  >
    <template #body>
      <slot />
    </template>
  </UModal>
  <StickyContainer
    v-else-if="!isDesktop && open"
    :title="props.title"
    :dismissible="props.dismissible"
    @close="handleClose"
  >
    <slot />
  </StickyContainer>
</template>
