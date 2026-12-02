<script setup lang="ts">
import { viewForPath } from '../../constants/views'

const route = useRoute()
const { t } = useI18n()
const { isDesktop } = useDeviceType()

/** The title names the active View; the selector only switches between them. */
const title = computed(() => {
  const view = viewForPath(route.path)
  return view ? t(view.labelKey) : ''
})
</script>

<template>
  <AppHeader :title="title">
    <template v-if="isDesktop" #title-actions>
      <ViewSelector />
    </template>
    <template v-if="$slots.toolbar" #left>
      <slot name="toolbar" />
    </template>
    <template v-if="$slots.right" #right>
      <slot name="right" />
    </template>
  </AppHeader>
  <slot />
</template>
