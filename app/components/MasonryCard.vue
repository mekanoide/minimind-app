<script lang="ts" setup>
const cardRef = ref<HTMLElement | null>(null)
const cardHeight = ref<number>(0)

onMounted(() => {
  nextTick(() => {
    cardHeight.value = cardRef.value?.offsetHeight ?? 0
  })
})
</script>

<template>
  <div
    ref="cardRef"
    class="block cursor-pointer border border-neutral-900/20 dark:border-neutral-100/20 rounded-3xl hover:bg-elevated/10 transition-all duration-200 p-4 select-none"
    :style="`grid-row-end: span ${Math.ceil(cardHeight / 24)}`"
  >
    <div class="overflow-hidden">
      <slot />
    </div>
  </div>
</template>
