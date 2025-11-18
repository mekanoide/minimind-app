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
    class="grid-row-span-1"
    :style="`grid-row-end: span ${Math.ceil(cardHeight / 24)}`"
  >
    <UCard variant="outline">
      <slot />
    </UCard>
  </div>
</template>
