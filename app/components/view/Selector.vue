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

function isActive(view: ViewDefinition): boolean {
  return view.id === activeId.value
}

function linkClass(view: ViewDefinition): string {
  if (props.variant === 'bar') {
    return [
      'flex flex-1 flex-col items-center justify-center gap-1 rounded-xl px-2 py-1 text-xs font-bold transition-colors',
      isActive(view) ? 'text-primary' : 'text-dimmed hover:text-default'
    ].join(' ')
  }
  return [
    'flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-bold transition-colors',
    isActive(view)
      ? 'bg-primary text-inverted'
      : 'text-dimmed hover:bg-elevated hover:text-default'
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
      v-for="view in VIEWS"
      :key="view.id"
      :to="view.to"
      :aria-label="t(view.labelKey)"
      :aria-current="isActive(view) ? 'page' : undefined"
      :class="linkClass(view)"
    >
      <UIcon :name="view.icon" :class="variant === 'bar' ? 'size-6' : 'size-4'" />
      <span :class="variant === 'header' ? 'hidden md:inline' : undefined">
        {{ t(view.labelKey) }}
      </span>
    </NuxtLink>
  </nav>
</template>
