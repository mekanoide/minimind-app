<script lang="ts" setup>
import { SPACE_COLOR_NAMES } from '../../constants/colors'

const props = defineProps<{
  selected?: string
}>()

const emit = defineEmits<{
  (e: 'select', color: string): void
}>()

const { t } = useI18n()
</script>

<template>
  <ul class="w-full grid grid-cols-3 gap-2">
    <li v-for="colorName in SPACE_COLOR_NAMES" :key="colorName" class="relative">
      <button
        type="button"
        class="rounded-lg w-full h-full min-h-12"
        :aria-label="t('contexts.color_name', { number: colorName })"
        :aria-pressed="props.selected === colorName"
        :style="{ backgroundColor: `var(--color-context-${colorName}-bg)` }"
        @click="emit('select', colorName)"
      />
      <!-- A ring would vanish when the colour is also the primary one. -->
      <UIcon
        v-if="props.selected === colorName"
        name="i-iconoven-check-circle"
        size="24"
        class="pointer-events-none absolute inset-0 m-auto text-inverted"
        aria-hidden="true"
      />
    </li>
  </ul>
</template>
