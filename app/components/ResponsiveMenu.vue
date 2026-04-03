<script setup lang="ts">
import type { DropdownMenuItem } from '#ui/types'

const { isDesktop } = useDeviceType()

const props = defineProps<{
  items: DropdownMenuItem[]
  icon?: string
}>()

const open = defineModel<boolean>()

function handleClick(callback: () => void) {
  callback()
  open.value = false
}
</script>

<template>
  <!-- Desktop: Dropdown -->
  <UDropdownMenu v-if="isDesktop" :items="props.items" size="xl">
    <slot />
  </UDropdownMenu>
  <!-- Mobile: Drawer -->
  <UDrawer v-else v-model:open="open" :handle="false" inset class="z-50">
    <slot />
    <template #body>
      <div class="grid gap-2">
        <UButton
          v-for="item in props.items"
          :key="item.label"
          variant="ghost"
          color="neutral"
          size="xl"
          :label="item.label"
          :icon="item.icon"
          @click="handleClick(item.onClick)"
        />
      </div>
    </template>
  </UDrawer>
</template>
