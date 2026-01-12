<script lang="ts" setup>
const progress = defineModel<'completed' | 'in-progress' | 'pending'>({
  required: true
})

const classes = computed(() => {
  return {
    'bg-primary text-inverted': progress.value === 'completed',
    'border border-neutral-500':
      progress.value === 'pending' || progress.value === 'in-progress'
  }
})

const icon = computed(() => {
  if (progress.value === 'completed') {
    return 'i-tabler-check'
  }
  if (progress.value === 'in-progress') {
    return 'i-tabler-refresh'
  }
  return ''
})

function handleProgress() {
  if (progress.value === 'pending') {
    progress.value = 'completed'
  } else {
    progress.value = 'pending'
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
      v-if="progress === 'completed' || progress === 'in-progress'"
      :name="icon"
      color="inverted"
      size="24"
    />
  </button>
</template>
