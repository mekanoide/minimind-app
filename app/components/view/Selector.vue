<script setup lang="ts">
import { VIEWS, viewForPath } from '../../constants/views'
import type { ViewDefinition } from '../../constants/views'

const props = withDefaults(
  defineProps<{
    /** `header` is the inline segmented control; `bar` is the mobile bottom bar. */
    variant?: 'header' | 'bar'
  }>(),
  { variant: 'header' }
)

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

function linkClass(active: boolean): string {
  if (props.variant === 'bar') {
    return [
      'flex flex-1 flex-col items-center justify-center gap-1 rounded-xl px-2 py-1 text-xs font-bold transition-colors',
      active ? 'text-primary' : 'text-dimmed hover:text-default'
    ].join(' ')
  }

  return [
    'flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-bold transition-colors',
    active ? 'bg-primary text-inverted' : 'text-dimmed hover:bg-elevated hover:text-default'
  ].join(' ')
}

const navClass = computed(() =>
  props.variant === 'bar'
    ? 'flex w-full items-stretch gap-2'
    : 'flex items-center gap-1 rounded-xl bg-elevated p-1 ring ring-default'
)
</script>

<template>
  <nav :aria-label="t('views.navigation')" :class="navClass">
    <NuxtLink
      to="/"
      :class="linkClass(isHome)"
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
      :class="linkClass(isActive(view))"
      :aria-label="t(view.labelKey)"
      :aria-current="isActive(view) ? 'page' : undefined"
    >
      <UIcon :name="view.icon" :size="24" />
      <span>{{ t(view.labelKey) }}</span>
    </NuxtLink>
  </nav>
</template>
