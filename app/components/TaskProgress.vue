<script lang="ts" setup>
const completed = defineModel<boolean>()

const isChecked = ref<boolean>(completed.value === true)

const buttonClasses = computed(() => {
  return {
    'bg-primary text-inverted': isChecked.value === true,
    'ring ring-neutral-900/20 dark:ring-neutral-100/20':
      isChecked.value === false
  }
})

function toggleProgress() {
  isChecked.value = !isChecked.value
  setTimeout(() => {
    completed.value = isChecked.value
  }, 600)
}

const iconStyle = computed(() => {
  if (isChecked.value === true) {
    return 'clip-path: circle(100% at 0% 50%)'
  }
  return 'clip-path: circle(0% at 0% 50%)'
})
</script>

<template>
  <button
    type="button"
    class="rounded-3xl flex items-center justify-center w-6 h-6 transition-all duration-400"
    :class="buttonClasses"
    @click="toggleProgress"
  >
    <UIcon
      v-if="isChecked === true"
      class="transition-all duration-400"
      :style="iconStyle"
      name="i-tabler-check"
      color="inverted"
      size="24"
    />
  </button>
</template>
