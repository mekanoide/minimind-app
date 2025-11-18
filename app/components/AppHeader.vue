<script setup lang="ts">
const menuItems = [
  { label: 'Notas', icon: 'i-tabler-pencil', value: 'notes' },
  { label: 'Tareas', icon: 'i-tabler-checkbox', value: 'tasks' },
  { label: 'Marcadores', icon: 'i-tabler-link', value: 'links' }
]

const currentView = ref('notes')

const emit = defineEmits<(e: 'update:currentView', value: string) => void>()
</script>

<template>
  <header class="grid h-full items-between">
    <div>
      <h1 class="text-xl font-bold">MiniMind</h1>
      <nav class="space-y-2">
        <UButton
          v-for="item in menuItems"
          :key="item.value"
          :icon="item.icon"
          :color="currentView === item.value ? 'primary' : 'neutral'"
          variant="ghost"
          class="w-full justify-start"
          @click="emit('update:currentView', item.value)"
        >
          {{ item.label }}
        </UButton>
      </nav>
    </div>
    <ColorModeToggle />
  </header>
</template>