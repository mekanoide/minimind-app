<!-- components/ReferenceSuggestionList.vue -->
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Reference } from '~/types/content'

interface Props {
  items: Reference[]
  command: (item: { id: string; name: string }) => void
  query: string
}

const props = defineProps<Props>()
const emit = defineEmits<{
  'create-new': [query: string]
}>()

const selectedIndex = ref(0)

watch(
  () => props.items,
  () => {
    selectedIndex.value = 0
  }
)

const canCreateNew = computed(() => {
  return props.query.trim().length > 0
})

function onKeyDown({ event }: { event: KeyboardEvent }) {
  if (event.key === 'ArrowUp') {
    upHandler()
    return true
  }

  if (event.key === 'ArrowDown') {
    downHandler()
    return true
  }

  if (event.key === 'Enter') {
    enterHandler()
    return true
  }

  return false
}

function upHandler() {
  selectedIndex.value =
    (selectedIndex.value + props.items.length - 1) % props.items.length
}

function downHandler() {
  selectedIndex.value = (selectedIndex.value + 1) % props.items.length
}

function enterHandler() {
  selectItem(selectedIndex.value)
}

function selectItem(index: number) {
  const item = props.items[index]
  if (item) {
    props.command({ id: item.id, name: item.name })
  }
}

function createNewReference() {
  // Emitir evento para que el padre maneje la creación
  emit('create-new', props.query)
}

defineExpose({
  onKeyDown
})
</script>

<template>
  <div class="reference-suggestions">
    <template v-if="items.length > 0">
      <button
        v-for="(item, index) in items"
        :key="item.id"
        class="suggestion-item"
        :class="{ 'is-selected': index === selectedIndex }"
        @click="selectItem(index)"
      >
        <div class="flex items-center gap-2">
          <div
            class="reference-badge"
            :style="{ backgroundColor: item.color || '#e5e7eb' }"
          >
            @{{ item.name }}
          </div>
        </div>
        <div
          v-if="item.description"
          class="suggestion-description"
        >
          {{ item.description }}
        </div>
      </button>
    </template>

    <button
      v-if="canCreateNew"
      class="suggestion-item create-new"
      :class="{ 'is-selected': selectedIndex === items.length }"
      @click="createNewReference"
    >
      <UIcon name="i-tabler-plus" />
      Create reference "{{ query }}"
    </button>

    <div
      v-if="items.length === 0 && !canCreateNew"
      class="no-results"
    >
      No references found
    </div>
  </div>
</template>

<style scoped>
.reference-suggestions {
  background: white;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1);
  padding: 4px;
  min-width: 200px;
  max-width: 400px;
  max-height: 300px;
  overflow-y: auto;
}

.suggestion-item {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  width: 100%;
  padding: 8px 12px;
  border-radius: 4px;
  border: none;
  background: none;
  cursor: pointer;
  text-align: left;
  transition: background-color 0.15s;
}

.suggestion-item:hover,
.suggestion-item.is-selected {
  background-color: #f3f4f6;
}

.reference-badge {
  padding: 2px 8px;
  border-radius: 4px;
  font-weight: 500;
  font-size: 14px;
}

.suggestion-description {
  font-size: 12px;
  color: #6b7280;
  margin-top: 2px;
}

.create-new {
  border-top: 1px solid #e5e7eb;
  margin-top: 4px;
  padding-top: 8px;
  color: #3b82f6;
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 8px;
}

.no-results {
  padding: 16px;
  text-align: center;
  color: #9ca3af;
  font-size: 14px;
}
</style>
