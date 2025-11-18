export const useUseDate = () => {
  const { locale } = useI18n()

  const getToday = () => {
    const now = Date.now()
    // Resetear la hora a medianoche para comparaciones consistentes
    now.setHours(0, 0, 0, 0)
    return now
  }

  const formatDate = (date: Date) => {
    return new Intl.DateTimeFormat(locale.value, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(date)
  }

  const formatDateLong = (date: Date) => {
    return new Intl.DateTimeFormat(locale.value, {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    }).format(date)
  }

  const getTodayString = () => {
    return formatDate(getToday())
  }

  return {
    getToday,
    formatDate,
    formatDateLong,
    getTodayString
  }
}
