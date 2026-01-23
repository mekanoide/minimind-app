<script lang="ts" setup>
const completed = defineModel<boolean>()

const classes = computed(() => {
  return {
    'bg-primary text-inverted': completed.value === true,
    'ring ring-neutral-900/20 dark:ring-neutral-100/20':
      completed.value === false
  }
})

const icon = computed(() => {
  if (completed.value === true) {
    return 'i-tabler-check'
  }
  if (completed.value === false) {
    return 'i-tabler-refresh'
  }
  return ''
})

function handleProgress() {
  if (completed.value === false) {
    completed.value = true
  } else {
    completed.value = false
  }
}
</script>

<template>
  <button
    type="button"
    class="rounded-3xl flex items-center justify-center w-6 h-6"
    :class="classes"
    @click="handleProgress"
  >
    <UIcon
      v-if="completed === true"
      :name="icon"
      color="inverted"
      size="24"
    />
  </button>
</template>
