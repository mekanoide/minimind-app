<script lang="ts" setup>
import { CONTEXT_COLOR_NAMES } from '../constants/colors'
function handleOpenColorPicker(id: string) {
  colorPickerSelected.value = id
}

function handleCloseColorPicker() {
  colorPickerSelected.value = null
}

function handleFinishEditingContext() {
  isEditingContext.value = false
}

function handleSelectColor(color: string): void {
  contextsStore.updateContext({ id: context.id, color: color })
}
</script>

<template>
  <section class="space-y-4">
    <header class="flex gap-2 items-center">
      <UButton
        icon="i-tabler-arrow-left"
        variant="ghost"
        color="neutral"
        @click="handleCloseColorPicker"
      />
      <h3 class="font-semibold">{{ $t('contexts.pick_color') }}</h3>
    </header>
    <ul class="grid grid-cols-3 gap-2">
      <li
        v-for="colorName in CONTEXT_COLOR_NAMES"
        :key="colorName"
      >
        <button
          class="block w-full aspect-video rounded-3xl"
          :style="{ backgroundColor: `var(--color-context-${colorName})` }"
          @click="handleSelectColor(colorName)"
        />
      </li>
    </ul>
  </section>
</template>
