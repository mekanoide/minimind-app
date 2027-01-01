<script setup lang="ts">
import type { DateValue } from '@internationalized/date'
import { calendarDayToTimestamp } from '../../utils/document-views'

const props = defineProps<{
  /** Local midnight timestamps of the days that have a matching Document. */
  availableDays: Set<number>
}>()

const selectedDates = defineModel<DateValue[] | undefined>({ default: [] })
const dates = computed(() => selectedDates.value ?? [])

const { t, locale } = useI18n()

const isFiltering = computed(() => dates.value.length > 0)

function hasEntries(date: { year: number; month: number; day: number }): boolean {
  return props.availableDays.has(calendarDayToTimestamp(date))
}

function clear(): void {
  selectedDates.value = []
}
</script>

<template>
  <UiPopover :label="t('views.filter_by_date')">
    <UButton
      :color="isFiltering ? 'primary' : 'neutral'"
      variant="ghost"
      icon="i-iconoven-calendar"
      size="xl"
      :aria-label="t('views.filter_by_date')"
      :title="t('views.filter_by_date')"
      :aria-pressed="isFiltering"
    />
    <template #content>
      <div class="space-y-2 p-2">
        <UCalendar
          v-model="selectedDates"
          multiple
          :locale="locale"
          size="lg"
        >
          <template #day="{ day }">
            <UChip :show="hasEntries(day)" size="sm" color="primary">
              {{ day.day }}
            </UChip>
          </template>
        </UCalendar>
        <UButton
          v-if="isFiltering"
          :label="t('views.clear_date_filter')"
          variant="ghost"
          color="neutral"
          block
          @click="clear"
        />
      </div>
    </template>
  </UiPopover>
</template>
