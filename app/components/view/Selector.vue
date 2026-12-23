<script setup lang="ts">
import { VIEWS } from '../../constants/views'
import type { ViewDefinition } from '../../../types/views'
import { viewForPath } from '../../utils/views'

const route = useRoute()
const { t } = useI18n()
const { count: notificationCount } = useNotificationFeed()

const activeId = computed(() => viewForPath(route.path)?.id)
const isNotifications = computed(() => {
  const normalized = route.path.replace(/\/+$/, '') || '/'
  return normalized === '/notifications'
})

function isActive(view: ViewDefinition): boolean {
  return view.id === activeId.value
}
</script>

<template>
  <nav :aria-label="t('views.navigation')" class="flex w-full items-stretch gap-2">
    <NuxtLink
      v-for="view in VIEWS"
      :key="view.id"
      :to="view.to"
      class="flex flex-1 flex-col items-center justify-center gap-1 rounded-xl px-2 py-1 text-xs transition-colors"
      active-class="text-primary"
      :aria-label="t(view.labelKey)"
      :aria-current="isActive(view) ? 'page' : undefined"
    >
      <UIcon :name="view.icon" :size="24" />
      <span>{{ t(view.labelKey) }}</span>
    </NuxtLink>
    <NuxtLink
      to="/notifications"
      class="flex flex-1 flex-col items-center justify-center gap-1 rounded-xl px-2 py-1 text-xs transition-colors"
      active-class="text-primary"
      :aria-label="
        notificationCount > 0
          ? t('notifications_count', { count: notificationCount })
          : t('notifications')
      "
      :aria-current="isNotifications ? 'page' : undefined"
    >
      <span class="relative inline-flex">
        <UIcon name="i-iconoven-bell" :size="24" />
        <AppNotificationBadge :count="notificationCount" />
      </span>
      <span>{{ t('notifications') }}</span>
    </NuxtLink>
  </nav>
</template>
