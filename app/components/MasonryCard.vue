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
  <div
    ref="cardRef"
    class="block cursor-pointer ring ring-neutral-900/20 dark:ring-neutral-100/20 rounded-3xl hover:bg-elevated/10 hover:ring-primary transition-all duration-300"
    :style="`grid-row-end: span ${Math.ceil(cardHeight / 24)}`">
    <NuxtLink
      :to="to"
      class="block w-full h-full p-4 overflow-hidden">
      <slot />
    </NuxtLink>
  </div>
</template>
