<script setup lang="ts">
import { CalendarDate } from '@internationalized/date'
import type { DateValue } from '@internationalized/date'
import type { Priority } from '../../../types/content'
import type { TaskStatus } from '../../../types/v6'
import { BOARD_COLUMNS } from '../../constants/board'
import { calendarDayToTimestamp } from '../../utils/document-views'

const props = withDefaults(
  defineProps<{
    disabled?: boolean
    /** `sidebar` is the desktop panel; `bar` is the compact mobile subheader. */
    variant?: 'sidebar' | 'bar'
  }>(),
  { disabled: false, variant: 'sidebar' }
)

const status = defineModel<TaskStatus>('status', { default: 'idea' })
const priority = defineModel<Priority>('priority', { default: null })
const due = defineModel<number | null>('due', { default: null })

const { t, locale } = useI18n()

/** `null` is the default priority: the medium step. */
const effectivePriority = computed<Exclude<Priority, null>>(() => priority.value ?? 'medium')

const PRIORITY_OPTIONS: readonly {
  value: Exclude<Priority, null>
  labelKey: string
}[] = [
  { value: 'low', labelKey: 'priority.low' },
  { value: 'medium', labelKey: 'priority.medium' },
  { value: 'high', labelKey: 'priority.high' }
]

const isPickingDue = ref(false)

const calendarValue = computed({
  get: () => {
    if (due.value === null) return undefined
    const date = new Date(due.value)
    return new CalendarDate(date.getFullYear(), date.getMonth() + 1, date.getDate())
  },
  set: (value: DateValue | undefined) => {
    due.value = value ? calendarDayToTimestamp(value) : null
    isPickingDue.value = false
  }
})

const dueLabel = computed(() => {
  if (due.value === null) return t('views.no_due_date')
  return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(due.value)
})

function clearDue(): void {
  due.value = null
  isPickingDue.value = false
}
</script>

<template>
  <div
    :class="
      variant === 'sidebar'
        ? 'space-y-8 p-4'
        : 'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-4 py-2'
    "
  >
    <section :class="variant === 'sidebar' ? 'space-y-2' : 'col-span-2'">
      <h2 v-if="variant === 'sidebar'" class="text-sm font-bold text-muted">
        {{ t('views.status') }}
      </h2>
      <fieldset
        :aria-label="t('views.status')"
        :class="variant === 'sidebar' ? 'flex flex-col gap-1' : 'grid grid-cols-4 gap-1'"
      >
        <UButton
          v-for="column in BOARD_COLUMNS"
          :key="String(column.status)"
          type="button"
          :label="t(column.labelKey)"
          :icon="variant === 'sidebar' ? column.icon : undefined"
          :variant="status === column.status ? 'solid' : 'outline'"
          :color="status === column.status ? 'primary' : 'neutral'"
          :aria-pressed="status === column.status"
          :disabled="props.disabled"
          :size="variant === 'sidebar' ? 'lg' : 'sm'"
          class="w-full"
          :class="variant === 'sidebar' ? 'justify-start' : 'justify-center'"
          @click="status = column.status"
        />
      </fieldset>
    </section>

    <USeparator
      v-if="variant === 'sidebar'"
      orientation="horizontal"
      color="neutral"
      class="w-full"
    />

    <section :class="variant === 'sidebar' ? 'space-y-2' : ''">
      <h2 v-if="variant === 'sidebar'" class="text-sm font-bold text-muted">
        {{ t('priority.label') }}
      </h2>
      <fieldset :aria-label="t('priority.label')">
        <UButton
          v-for="option in PRIORITY_OPTIONS"
          :key="option.value"
          type="button"
          :label="t(option.labelKey)"
          :variant="effectivePriority === option.value ? 'solid' : 'outline'"
          :color="effectivePriority === option.value ? 'primary' : 'neutral'"
          :aria-pressed="effectivePriority === option.value"
          :disabled="props.disabled"
          :size="variant === 'sidebar' ? 'lg' : 'sm'"
          :class="variant === 'sidebar' ? 'w-full justify-center' : 'flex-1 justify-center'"
          @click="priority = option.value"
        />
      </fieldset>
    </section>

    <USeparator
      v-if="variant === 'sidebar'"
      orientation="horizontal"
      color="neutral"
      class="w-full"
    />

    <section :class="variant === 'sidebar' ? 'space-y-2' : 'relative'">
      <h2 v-if="variant === 'sidebar'" class="text-sm font-bold text-muted">
        {{ t('views.due_date') }}
      </h2>
      <UButton
        icon="i-iconoven-calendar"
        :label="dueLabel"
        variant="outline"
        color="neutral"
        :block="variant === 'sidebar'"
        :size="variant === 'sidebar' ? 'lg' : 'sm'"
        :disabled="props.disabled"
        :aria-label="variant === 'bar' ? `${t('views.due_date')}: ${dueLabel}` : undefined"
        :aria-expanded="isPickingDue"
        @click="isPickingDue = !isPickingDue"
      />
      <div
        v-if="isPickingDue"
        :class="
          variant === 'sidebar'
            ? ''
            : 'absolute end-0 top-full z-40 mt-2 rounded-xl bg-default p-2 ring ring-default'
        "
      >
        <UCalendar
          v-model="calendarValue"
          :locale="locale"
          :size="variant === 'sidebar' ? 'lg' : 'md'"
          class="self-center"
        />
        <UButton
          v-if="due !== null && variant === 'bar'"
          type="button"
          :label="t('views.clear')"
          variant="ghost"
          color="neutral"
          size="sm"
          block
          :disabled="props.disabled"
          @click="clearDue"
        />
      </div>
      <UButton
        v-if="due !== null && variant === 'sidebar'"
        type="button"
        :label="t('views.clear')"
        variant="ghost"
        color="neutral"
        size="lg"
        block
        :disabled="props.disabled"
        @click="clearDue"
      />
    </section>
  </div>
</template>
