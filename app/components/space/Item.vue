<script lang="ts" setup>
import type { Space } from '../../../types/v6'

const spacesStore = useSpacesStore()

const { t } = useI18n()
const { space } = defineProps<{
  space: Space
}>()

const emit = defineEmits<{
  (e: 'select'): void
}>()

const kind = computed(() => spacesStore.spaceKind(space.id))
const pendingRequests = computed(() => spacesStore.pendingRequestsFor(space.id))

const badge = computed(() => {
  if (kind.value === 'read_only') {
    return {
      icon: 'i-iconoven-lock',
      label: t('spaces.badge.read_only')
    }
  }
  if (kind.value === 'member') {
    return {
      icon: 'i-iconoven-users',
      label: t('spaces.badge.member')
    }
  }
  return null
})

function handleSelectSpace() {
  spacesStore.setCurrentSpace(space)
  emit('select')
}
</script>

<template>
  <li>
    <UButton
      variant="ghost"
      color="neutral"
      size="xl"
      class="w-full flex items-center justify-between gap-2 p-2 hover:bg-accented/50 transition-colors duration-200 rounded-xl font-normal"
      :class="{ 'text-primary font-bold': space.id === spacesStore.currentSpace?.id }"
      @click="handleSelectSpace"
    >
      <div
        class="w-5 h-5 rounded-xl"
        :style="{
          backgroundColor: `var(--color-context-${space.color}-bg)`
        }"
      ></div>
      <span class="flex-1 truncate text-left">
        {{ space.name }}
      </span>
      <span v-if="badge" class="flex items-center gap-1 text-xs shrink-0" :aria-label="badge.label">
        <UIcon :name="badge.icon" size="24" />
      </span>
      <span
        v-if="pendingRequests > 0"
        class="rounded-full px-2 py-0.5 text-xs shrink-0 bg-inverted/20"
        :aria-label="$t('spaces.pending_requests', { count: pendingRequests })"
      >
        {{ pendingRequests }}
      </span>
      <UIcon
        v-if="space.id === spacesStore.currentSpace?.id"
        name="i-iconoven-check-circle"
        class="ml-auto text-current"
        size="24"
      />
    </UButton>
  </li>
</template>
