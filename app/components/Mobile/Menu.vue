<script setup lang="ts">
const { t } = useI18n()

const menuItems = [
  {
    label: t('notes.title'),
    icon: 'i-tabler-edit',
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
  /*  {
    label: t('links.title'),
    icon: 'i-tabler-link',
    value: 'links',
    to: '/links'
  } */
]
</script>

<template>
  <nav
    role="navigation"
    class="flex gap-2 justify-around items-center px-4 h-16 bg-elevated/60 z-10 rounded-3xl backdrop-blur-lg"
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
      <UIcon
        :name="item.icon"
        size="24"
      />
    </ULink>
  </nav>
</template>
