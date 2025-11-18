<script setup lang="ts">
const { t } = useI18n()

const menuItems = [
  {
    label: t('notes.title'),
    icon: 'i-tabler-pencil',
    value: 'notes',
    to: '/notes'
  },
  {
    label: t('lists.title'),
    icon: 'i-tabler-list',
    value: 'lists',
    to: '/lists'
  },
  {
    label: t('tasks.title'),
    icon: 'i-tabler-checkbox',
    value: 'tasks',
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
    class="flex gap-2 justify-around items-center w-full px-4 h-16 bg-neutral-100 dark:bg-neutral-900 z-10"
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
