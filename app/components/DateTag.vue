<script lang="ts" setup>
const { t, locale } = useI18n()

const props = defineProps<{
  date: number
}>()

const formattedDate = computed(() => {
  const date = new Date(props.date)
  const today = new Date()
  const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000)
  if (date.toDateString() === today.toDateString()) {
    return t('today')
  } else if (date.toDateString() === tomorrow.toDateString()) {
    return t('tomorrow')
  } else if (date.toDateString() < today.toDateString()) {
    return t('overdue')
  }
  const options: Intl.DateTimeFormatOptions = {
    dateStyle: 'medium'
  }
  return date.toLocaleDateString(locale.value, options)
})

const formattedColor = computed(() => {
  const date = new Date(props.date)
  const today = new Date()
  const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000)
  if (
    date.toDateString() === tomorrow.toDateString() ||
    date.toDateString() === today.toDateString() ||
    date.toDateString() < today.toDateString()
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
