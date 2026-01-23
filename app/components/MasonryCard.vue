<script lang="ts" setup>
const cardRef = ref<HTMLElement | null>(null)
const cardHeight = ref<number>(0)

const { to } = defineProps<{
  to: string
}>()

onMounted(() => {
  nextTick(() => {
    cardHeight.value = cardRef.value?.offsetHeight ?? 0
  })
})
</script>

<template>
  <NuxtLink
    ref="cardRef"
    :to="to"
    class="grid-row-span-1 cursor-pointer ring ring-neutral-900/20 dark:ring-neutral-100/20 rounded-3xl overflow-hidden p-4 hover:bg-elevated/10 hover:ring-primary transition-all duration-300"
    :style="`grid-row-end: span ${Math.ceil(cardHeight / 24)}`"
  >
    <slot />
  </NuxtLink>
</template>
