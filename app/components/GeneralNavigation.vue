<script setup lang="ts">
const { t } = useI18n()

const emit = defineEmits<{
  (e: 'close'): void
}>()

const menuItems = [
  {
    label: t('notes.title'),
    icon: 'i-tabler-pencil',
    to: '/notes'
  },
  {
    label: t('lists.title'),
    icon: 'i-tabler-list',
    to: '/lists'
  },
  {
    label: t('tasks.title'),
    icon: 'i-tabler-checkbox',
    to: '/tasks'
  }
]

function handleClose() {
  emit('close')
}
</script>

<template>
  <section class="space-y-4">
    <div class="space-y-2">
      <NuxtLink
        v-for="item in menuItems"
        :key="item.to"
        :to="item.to"
        size="xl"
        class="flex items-center gap-2 p-2 rounded-3xl font-semibold transition-all duration-300"
        @click="handleClose"
      >
        <UIcon
          :name="item.icon"
          size="24"
        />
        <span>{{ item.label }}</span>
      </NuxtLink>
    </div>
    <MuiSeparator />
    <NuxtLink
      to="/settings"
      size="xl"
      class="flex items-center gap-2 rounded-3xl p-2 font-semibold transition-all duration-300"
      @click="handleClose"
    >
      <UIcon
        name="i-tabler-settings"
        size="24"
      />
      <span>{{ $t('settings.title') }}</span>
    </NuxtLink>
  </section>
</template>

<style scoped>
.router-link-exact-active {
  background-color: var(--ui-primary);
  color: var(--color-neutral-900);
}
</style>
