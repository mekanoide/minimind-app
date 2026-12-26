<script lang="ts" setup>
const cardRef = ref<HTMLElement | null>(null)
const cardHeight = ref<number>(0)

const { selected } = defineProps<{
  selected: boolean
}>()

onMounted(() => {
  nextTick(() => {
    cardHeight.value = cardRef.value?.offsetHeight ?? 0
  })
})
</script>

<template>
  <div
    ref="cardRef"
    class="block cursor-pointer border border-default rounded-xl hover:bg-elevated/60 hover:border-highlighted transition-all duration-200 p-4 select-none"
    :style="`grid-row-end: span ${Math.ceil(cardHeight / 24)}`"
    :class="{ 'border-primary': selected }"
  >
    <div class="overflow-hidden space-y-2">
      <slot />
    </div>
  </div>
</template>
