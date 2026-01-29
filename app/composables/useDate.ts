export function useDate() {
  const { locale } = useI18n()

  /**
   * Normalizes a timestamp by removing hours/minutes/seconds
   * Only keeps day/month/year for comparisons
   */
  const normalizeDate = (timestamp: number): number => {
    const date = new Date(timestamp)
    date.setHours(0, 0, 0, 0)
    return date.getTime()
  }

  /**
   * Gets today's timestamp normalized (midnight)
   */
  const getToday = (): number => {
    return normalizeDate(Date.now())
  }

  /**
   * Gets tomorrow's normalized timestamp
   */
  const getTomorrow = (): number => {
    return getToday() + 24 * 60 * 60 * 1000
  }

  /**
   * Gets yesterday's normalized timestamp
   */
  const getYesterday = (): number => {
    return getToday() - 24 * 60 * 60 * 1000
  }

  /**
   * Formats a date in short format (DD/MM/YYYY)
   */
  const formatDate = (date: Date | number): string => {
    const dateObj = typeof date === 'number' ? new Date(date) : date
    return new Intl.DateTimeFormat(locale.value, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(dateObj)
  }

  /**
   * Formats a date in long format (January 1, 2024)
   */
  const formatDateLong = (date: Date | number): string => {
    const dateObj = typeof date === 'number' ? new Date(date) : date
    return new Intl.DateTimeFormat(locale.value, {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    }).format(dateObj)
  }

  /**
   * Formats a date in medium format (Jan 1, 2024)
   */
  const formatDateMedium = (date: Date | number): string => {
    const dateObj = typeof date === 'number' ? new Date(date) : date
    return new Intl.DateTimeFormat(locale.value, {
      dateStyle: 'medium'
    }).format(dateObj)
  }

  /**
   * Gets today's date as a formatted string
   */
  const getTodayString = (): string => {
    return formatDate(getToday())
  }

  /**
   * Compares a timestamp with relevant dates
   */
  const compareDates = (timestamp: number) => {
    const normalized = normalizeDate(timestamp)
    const today = getToday()
    const tomorrow = getTomorrow()
    const yesterday = getYesterday()

    return {
      isToday: normalized === today,
      isTomorrow: normalized === tomorrow,
      isYesterday: normalized === yesterday,
      isPast: normalized < today,
      isFuture: normalized > today,
      isWithinDays: (days: number) =>
        normalized <= today + days * 24 * 60 * 60 * 1000,
      daysFromToday: Math.floor((normalized - today) / (24 * 60 * 60 * 1000))
    }
  }

  return {
    normalizeDate,

    getToday,
    getTomorrow,
    getYesterday,
    getTodayString,

    formatDate,
    formatDateLong,
    formatDateMedium,

    compareDates
  }
}
