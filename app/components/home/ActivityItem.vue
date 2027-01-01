<script setup lang="ts">
import type { Space } from '../../../types/v6'
import type {
  HomeRow,
  HomeText,
  HomeTextParam
} from '../../utils/home-item'

const { row } = defineProps<{
  row: HomeRow
}>()

const emit = defineEmits<{
  (event: 'review', space: Space): void
  (event: 'dismissInvitation'): void
}>()

const { t } = useI18n()
const NuxtLink = resolveComponent('NuxtLink')

function param(value: HomeTextParam): string | number {
  if (typeof value === 'object') return text(value)
  return value
}

function text(value: HomeText): string {
  if (typeof value === 'string') return value
  const params = value.params
    ? Object.fromEntries(
        Object.entries(value.params).map(([name, item]) => [name, param(item)])
      )
    : {}
  return t(value.key, params)
}

function review(space: Space): void {
  emit('review', space)
}

const rowClass = computed(() => (row.surface === 'notice' ? 'flex-wrap' : ''))

const iconClass = computed(
  () =>
    ({
      primary: 'text-primary',
      muted: 'text-muted',
      warning: 'text-warning'
    })[row.icon.tone]
)

const titleClass = computed(() =>
  row.titleEmphasis === 'content' ? 'text-toned font-normal' : 'font-bold'
)

const deadlineClass = computed(() =>
  row.trailing.kind === 'deadline' && row.trailing.overdue
    ? 'text-error font-bold'
    : 'text-toned font-bold'
)
</script>

<template>
  <li>
    <component
      :is="row.to ? NuxtLink : 'div'"
      :to="row.to"
      class="flex gap-4 items-center hover:bg-elevated/60 transition-all duration-200 p-4 border border-default rounded-xl"
      :class="rowClass"
    >
      <UIcon
        :name="row.icon.name"
        class="shrink-0 text-xl"
        :class="iconClass"
        aria-hidden="true"
        size="24"
      />
      <span class="min-w-0 flex-1">
        <span class="line-clamp-2" :class="titleClass">
          {{ text(row.title) }}
        </span>
        <span v-if="row.subtitle" class="block truncate text-sm text-muted">
          {{ text(row.subtitle) }}
        </span>
      </span>

      <template v-if="row.trailing.kind === 'deadline'">
        <time
          :datetime="new Date(row.trailing.due).toISOString()"
          class="shrink-0 text-sm tabular-nums"
          :class="deadlineClass"
        >
          {{ text(row.trailing.label) }}
        </time>
      </template>

      <template v-else>
        <UButton
          v-if="row.trailing.action.kind === 'navigate'"
          :to="row.trailing.action.to"
          :variant="row.trailing.action.emphasis === 'outline' ? 'outline' : 'solid'"
          :color="row.trailing.action.emphasis === 'outline' ? 'neutral' : 'primary'"
          size="sm"
          :label="text(row.trailing.action.label)"
        />
        <UButton
          v-else-if="row.trailing.action.kind === 'review'"
          size="sm"
          :label="text(row.trailing.action.label)"
          @click="review(row.trailing.action.space)"
        />
        <UButton
          v-else
          size="sm"
          :variant="row.trailing.action.emphasis === 'outline' ? 'outline' : 'solid'"
          :color="row.trailing.action.emphasis === 'outline' ? 'neutral' : 'primary'"
          :label="text(row.trailing.action.label)"
          @click="emit('dismissInvitation')"
        />
      </template>
    </component>
  </li>
</template>
