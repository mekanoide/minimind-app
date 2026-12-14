<script setup lang="ts">
import { CalendarDate } from '@internationalized/date'
import type { DateValue } from '@internationalized/date'
import type { Priority } from '../../../types/content'
import type { DocumentStatus } from '../../../types/v6'
import { BOARD_COLUMNS } from '../../constants/board'
import { calendarDayToTimestamp } from '../../utils/document-views'

const props = withDefaults(
  defineProps<{
    disabled?: boolean
  }>(),
  { disabled: false }
)

const status = defineModel<DocumentStatus>('status', { default: null })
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

/** The trigger mirrors the chosen status; `null` is the inbox column. */
const currentColumn = computed(
  () => BOARD_COLUMNS.find((column) => column.status === status.value) ?? BOARD_COLUMNS[0]!
)

const triggerLabel = computed(() => `${t('views.status')}: ${t(currentColumn.value.labelKey)}`)

const hasDetails = computed(
  () => status.value !== null || effectivePriority.value !== 'medium' || due.value !== null
)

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
  return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(
    due.value
  )
})

function clearDue(): void {
  due.value = null
  isPickingDue.value = false
}
</script>

<template>
  <UiPopover>
    <UButton
      icon="i-iconoven-task"
      variant="ghost"
      :color="hasDetails ? 'primary' : 'neutral'"
      size="lg"
      :disabled="disabled"
      :aria-label="triggerLabel"
      :title="triggerLabel"
    />
    <template #content>
      <div class="w-80 max-w-full space-y-3 p-2">
        <section class="space-y-2">
          <h3 class="font-bold text-sm text-muted">{{ t('views.status') }}</h3>
          <div class="grid grid-cols-2 gap-2">
            <UButton
              v-for="column in BOARD_COLUMNS"
              :key="String(column.status)"
              type="button"
              :label="t(column.labelKey)"
              :icon="column.icon"
              :variant="status === column.status ? 'solid' : 'outline'"
              :color="status === column.status ? 'primary' : 'neutral'"
              :aria-pressed="status === column.status"
              :disabled="props.disabled"
              class="w-full justify-start"
              @click="status = column.status"
            />
          </div>
        </section>
        <USeparator orientation="horizontal" color="neutral" class="w-full my-4" />
        <section class="space-y-2">
          <h3 class="font-bold text-sm text-muted">{{ t('priority.label') }}</h3>
          <div class="grid grid-cols-3 gap-2">
            <UButton
              v-for="option in PRIORITY_OPTIONS"
              :key="option.value"
              type="button"
              :label="t(option.labelKey)"
              :variant="effectivePriority === option.value ? 'solid' : 'outline'"
              :color="effectivePriority === option.value ? 'primary' : 'neutral'"
              :aria-pressed="effectivePriority === option.value"
              :disabled="props.disabled"
              class="w-full justify-center"
              @click="priority = option.value"
            />
          </div>
        </section>
        <USeparator orientation="horizontal" color="neutral" class="w-full my-4" />
        <section class="space-y-2">
          <h3 class="font-bold text-sm text-muted">{{ t('views.due_date') }}</h3>
          <UButton
            type="button"
            icon="i-iconoven-calendar"
            :label="dueLabel"
            variant="outline"
            color="neutral"
            block
            :disabled="props.disabled"
            :aria-expanded="isPickingDue"
            @click="isPickingDue = !isPickingDue"
          />
          <UCalendar
            v-if="isPickingDue"
            v-model="calendarValue"
            :locale="locale"
            size="lg"
            class="self-center"
          />
          <UButton
            v-if="due !== null"
            type="button"
            :label="t('views.clear')"
            variant="ghost"
            color="neutral"
            block
            :disabled="props.disabled"
            @click="clearDue"
          />
        </section>
      </div>
    </template>
  </UiPopover>
</template>
