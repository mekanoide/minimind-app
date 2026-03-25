<script setup lang="ts">
const { t } = useI18n()

const menuItems = [
  {
    label: t('journal.title'),
    icon: 'i-mingcute-diary-line',
    to: '/journal'
  },
  {
    label: t('notes.title'),
    icon: 'i-mingcute-sticker-line',
    to: '/notes'
  },
  {
    label: t('lists.title'),
    icon: 'i-mingcute-list-check-line',
    to: '/lists'
  },
  {
    label: t('tasks.title'),
    icon: 'i-mingcute-checkbox-line',
    to: '/tasks'
  }
]
</script>

<template>
  <nav
    role="navigation"
    class="flex gap-2 justify-around items-center px-4 h-16 bg-elevated/60 z-10 rounded-3xl backdrop-blur-xl"
  >
    <ULink
      v-for="item in menuItems"
      :key="item.value"
      as="button"
      color="neutral"
      active-color="primary"
      variant="ghost"
      :to="item.to"
      :aria-label="item.label"
      class="flex items-center justify-center"
    >
      <UIcon :name="item.icon" size="24" />
    </ULink>
  </nav>
</template>
