<!-- extensions/ReferenceComponent.vue -->
<script setup lang="ts">
import { NodeViewWrapper } from '@tiptap/vue-3'
import { computed } from 'vue'

interface Props {
  node: {
    attrs: {
      id: string
      name: string
    }
  }
  updateAttributes: (attributes: Record<string, unknown>) => void
  deleteNode: () => void
  selected: boolean
}

const props = defineProps<Props>()

// Aquí conectarás con tu composable cuando lo tengas
const referencesStore = useReferencesStore() // o useReferences()

const reference = computed(() => {
  // Buscar la referencia actual por ID
  return referencesStore.references.find((r) => r.id === props.node.attrs.id)
})

const displayName = computed(() => {
  // Si existe la referencia, mostrar su nombre actual
  // Si no existe (fue borrada), mostrar [Deleted]
  if (reference.value) {
    return reference.value.name
  }
  // Fallback al nombre guardado en el nodo
  return props.node.attrs.name || '[Deleted]'
})

const isDeleted = computed(() => {
  return !reference.value
})

function handleClick() {
  if (isDeleted.value) {
    return
  }

  // Aquí podrías abrir un modal con detalles
  // O navegar a la vista de la referencia
  console.log('Reference clicked:', reference.value)

  // Ejemplo: emitir evento para abrir modal
  // emit('open-reference-details', reference.value)
}
</script>

<template>
  <NodeViewWrapper
    as="span"
    class="reference-node"
    :class="{
      'reference-deleted': isDeleted,
      'reference-selected': selected
    }"
    :style="{
      color: isDeleted ? '#9ca3af' : 'inherit'
    }"
    @click="handleClick"
  >
    @{{ displayName }}
  </NodeViewWrapper>
</template>

<style scoped>
.reference-node {
  display: inline-block;
  padding: 2px 6px;
  border-radius: 4px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
  user-select: none;
  white-space: nowrap;
}

.reference-node:hover:not(.reference-deleted) {
  opacity: 0.8;
  transform: translateY(-1px);
}

.reference-deleted {
  background-color: #f3f4f6 !important;
  text-decoration: line-through;
  cursor: not-allowed;
}

.reference-selected {
  outline: 2px solid #3b82f6;
  outline-offset: 2px;
}
</style>
