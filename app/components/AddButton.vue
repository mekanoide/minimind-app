<script setup lang="ts">
const props = defineProps<{
  label: string
}>()

const emit = defineEmits<(e: 'add') => void>()

const spacesStore = useSpacesStore()
const isReadOnly = computed(() => spacesStore.isCurrentSpaceReadOnly)
</script>

<template>
  <UButton
    class="p-6 z-20 rounded-full"
    icon="i-mingcute-add-line"
    color="primary"
    size="xl"
    :aria-label="props.label"
    :disabled="isReadOnly"
    :title="isReadOnly ? $t('spaces.badge.read_only') : undefined"
    @click="emit('add')"
  />
</template>
