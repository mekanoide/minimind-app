<script lang="ts" setup>
const { t, locale } = useI18n()

const { date } = defineProps<{
  date: number
}>()

const dueDate = computed(() => normalizeDate(date))
const today = computed(() => normalizeDate(Date.now()))
const tomorrow = computed(() => today.value + 24 * 60 * 60 * 1000)

function normalizeDate(timestamp: number): number {
  const date = new Date(timestamp)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

const formattedDate = computed(() => {
  const dateDate = new Date(date)
  if (dueDate.value === today.value) {
    return t('today')
  } else if (dueDate.value === tomorrow.value) {
    return t('tomorrow')
  } else if (dueDate.value < today.value) {
    return t('overdue')
  }
  const options: Intl.DateTimeFormatOptions = {
    dateStyle: 'medium'
  }
  return dateDate.toLocaleDateString(locale.value, options)
})

const formattedColor = computed(() => {
  if (
    dueDate.value === tomorrow.value ||
    dueDate.value === today.value ||
    dueDate.value < today.value
  ) {
    return 'primary'
  }
  return 'neutral'
})
</script>

<template>
  <UBadge
    variant="outline"
    :color="formattedColor"
  >
    <span>{{ formattedDate }}</span>
  </UBadge>
</template>
