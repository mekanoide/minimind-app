<script lang="ts" setup>
import { CalendarDate } from '@internationalized/date'

const { t, locale } = useI18n()

const model = defineModel<number | undefined>()

const calendarValue = computed({
  get() {
    if (!model.value) return undefined

    const d = new Date(model.value)
    return new CalendarDate(d.getFullYear(), d.getMonth() + 1, d.getDate())
  },
  set(newValue) {
    if (!newValue) {
      model.value = undefined
      return
    }
    model.value = Date.parse(newValue.toString()) ?? undefined
  }
})

const formattedDate = computed(() => {
  if (!model.value) {
    return t('deadline')
  }
  const date = new Date(model.value)
  const options: Intl.DateTimeFormatOptions = {
    dateStyle: 'medium'
  }
  const today = new Date()
  const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000)
  if (date.toDateString() === today.toDateString()) {
    return t('today')
  } else if (date.toDateString() === tomorrow.toDateString()) {
    return t('tomorrow')
  }
  return date.toLocaleDateString(locale.value, options)
})
</script>

<template>
  <UPopover>
    <UButton
      color="neutral"
      variant="outline"
      size="xl"
      icon="i-mingcute-calendar-line"
      trailing-icon="i-mingcute-down-line"
    >
      {{ formattedDate }}
    </UButton>
    <template #content>
      <UCalendar
        v-model="calendarValue"
        :locale="locale"
        class="p-2"
        size="xl"
      />
    </template>
  </UPopover>
</template>
