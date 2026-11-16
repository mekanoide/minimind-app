<script lang="ts" setup>
import type { Context } from '../../types/content'

const contextsStore = useContextsStore()

const { t } = useI18n()
const { context } = defineProps<{
  context: Context
}>()

const emit = defineEmits<{
  (e: 'select'): void
}>()

const kind = computed(() => contextsStore.spaceKind(context.id))
const pendingRequests = computed(() =>
  contextsStore.pendingRequestsFor(context.id)
)

const badge = computed(() => {
  if (kind.value === 'read_only') {
    return {
      icon: 'i-mingcute-lock-line',
      label: t('spaces.badge.read_only')
    }
  }
  if (kind.value === 'member') {
    return {
      icon: 'i-mingcute-group-3-line',
      label: t('spaces.badge.member')
    }
  }
  return null
})

function handleSelectContext(context: Context) {
  contextsStore.setCurrentContext(context)
  emit('select')
}
</script>

<template>
  <UButton
    variant="solid"
    size="xl"
    class="w-full flex text-inverted items-center justify-between gap-2"
    :style="{
      backgroundColor: `var(--color-context-${context.color})`
    }"
    @click="handleSelectContext(context)"
  >
    <span class="flex-1 truncate text-left">
      {{ context.name }}
    </span>
    <SpaceSyncBadge :space-id="context.id" />
    <span
      v-if="badge"
      class="flex items-center gap-1 text-xs shrink-0 opacity-80"
    >
      <UIcon :name="badge.icon" size="16" />
      {{ badge.label }}
    </span>
    <span
      v-if="pendingRequests > 0"
      class="rounded-full px-2 py-0.5 text-xs shrink-0 bg-inverted/20"
      :aria-label="$t('spaces.pending_requests', { count: pendingRequests })"
    >
      {{ pendingRequests }}
    </span>
    <UIcon
      v-if="context.id === contextsStore.currentContext?.id"
      name="i-mingcute-check-line"
      class="ml-auto"
      size="24"
    />
  </UButton>
</template>
