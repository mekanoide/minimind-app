<script lang="ts" setup>
import { CONTEXT_COLOR_NAMES } from "../constants/colors";

const props = defineProps<{
  selected?: string;
}>();

const emit = defineEmits<{
  (e: "select", color: string): void;
}>();
</script>

<template>
  <ul class="grid grid-cols-3 gap-2">
    <li v-for="colorName in CONTEXT_COLOR_NAMES" :key="colorName" class="relative">
      <button
        type="button"
        class="rounded-lg w-full h-full min-h-12"
        :aria-pressed="props.selected === colorName"
        :style="{ backgroundColor: `var(--color-context-${colorName})` }"
        @click="emit('select', colorName)"
      />
      <!-- A ring would vanish when the colour is also the primary one. -->
      <UIcon
        v-if="props.selected === colorName"
        name="i-mingcute-check-line"
        size="24"
        class="pointer-events-none absolute inset-0 m-auto text-inverted"
      />
    </li>
  </ul>
</template>
