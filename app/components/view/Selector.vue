<script setup lang="ts">
import { VIEWS, viewForPath } from '../../constants/views'
import type { ViewDefinition } from '../../constants/views'

const route = useRoute()
const { t } = useI18n()

const activeId = computed(() => viewForPath(route.path)?.id)
const isHome = computed(() => {
  const normalized = route.path.replace(/\/+$/, '') || '/'
  return normalized === '/'
})

function isActive(view: ViewDefinition): boolean {
  return view.id === activeId.value
}
</script>

<template>
  <nav :aria-label="t('views.navigation')" class="flex w-full items-stretch gap-2">
    <NuxtLink
      to="/"
      class="flex flex-1 flex-col items-center justify-center gap-1 rounded-xl px-2 py-1 text-xs transition-colors"
      active-class="text-primary"
      :aria-label="t('home')"
      :aria-current="isHome ? 'page' : undefined"
    >
      <UIcon name="i-iconoven-home" :size="24" />
      <span>{{ t('home') }}</span>
    </NuxtLink>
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
  </nav>
</template>
