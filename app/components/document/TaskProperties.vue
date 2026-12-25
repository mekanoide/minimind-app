<script setup lang="ts">
import { CalendarDate } from '@internationalized/date'
import type { DateValue } from '@internationalized/date'
import type { TaskStatus } from '../../../types/v6'
import { BOARD_COLUMNS } from '../../constants/board'
import { HIGH_PRIORITY_ICON } from '../../constants/priorities'
import { calendarDayToTimestamp } from '../../utils/document-views'
import { XmlElement } from 'yjs'

const props = withDefaults(
  defineProps<{
    disabled?: boolean
  }>(),
  { disabled: false }
)

const status = defineModel<TaskStatus>('status', { default: 'idea' })
const priority = defineModel<boolean>('priority', { default: false })
const due = defineModel<number | null>('due', { default: null })

const { t, locale } = useI18n()

const isPickingDue = ref(false)
const dueWrapper = useTemplateRef<HTMLElement>('dueWrapper')

function closeDuePicker(restoreFocus = false): void {
  if (!isPickingDue.value) return
  isPickingDue.value = false
  if (restoreFocus) {
    void nextTick(() => {
      dueWrapper.value?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true })
    })
  }
}

function handleDocumentPointerDown(event: PointerEvent): void {
  if (!isPickingDue.value) return
  const target = event.target
  if (target instanceof Node && dueWrapper.value?.contains(target)) return
  closeDuePicker()
}

watch(isPickingDue, (open) => {
  if (open) document.addEventListener('pointerdown', handleDocumentPointerDown, true)
  else document.removeEventListener('pointerdown', handleDocumentPointerDown, true)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handleDocumentPointerDown, true)
})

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
  <div class="flex flex-col md:flex-row items-center gap-x-8 gap-y-4">
    <h3 class="sr-only">{{ $t('status') }}</h3>
    <UFieldGroup role="group" :aria-label="t('views.status')" class="w-full flex">
      <UButton
        v-for="column in BOARD_COLUMNS"
        :key="String(column.status)"
        :label="t(column.labelKey)"
        :variant="status === column.status ? 'solid' : 'outline'"
        :color="status === column.status ? 'primary' : 'neutral'"
        :aria-pressed="status === column.status"
        :disabled="props.disabled"
        size="lg"
        class="flex-1"
        @click="status = column.status"
      />
    </UFieldGroup>

    <div class="flex items-center gap-2">
      <UButton
        type="button"
        :label="t('priority.high_priority')"
        :icon="HIGH_PRIORITY_ICON"
        :variant="priority ? 'solid' : 'outline'"
        :color="priority ? 'primary' : 'neutral'"
        :aria-pressed="priority"
        :disabled="props.disabled"
        size="lg"
        @click="priority = !priority"
      />

      <div
        ref="dueWrapper"
        class="relative"
        @keydown.esc.stop.prevent="closeDuePicker(true)"
      >
        <UButton
          icon="i-iconoven-calendar"
          :label="dueLabel"
          variant="outline"
          color="neutral"
          size="lg"
          :disabled="props.disabled"
          :aria-label="`${t('views.due_date')}: ${dueLabel}`"
          :aria-expanded="isPickingDue"
          aria-haspopup="dialog"
          @click="isPickingDue = !isPickingDue"
        />
        <div
          v-if="isPickingDue"
          role="dialog"
          :aria-label="$t('views.due_date')"
          class="absolute end-0 top-full z-40 mt-2 rounded-xl bg-default p-2 ring ring-default"
        >
          <UCalendar v-model="calendarValue" :locale="locale" size="md" class="self-center" />
          <UButton
            v-if="due !== null"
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
      </div>
    </div>
  </div>
</template>
