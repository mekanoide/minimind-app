import { describe, it, expect } from 'vitest'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'

mockNuxtImport('useI18n', () => () => ({
  locale: { value: 'en-US' }
}))

import { useDate } from '../../app/composables/useDate'

const ONE_DAY_MS = 24 * 60 * 60 * 1000

describe('useDate', () => {
  describe('normalizeDate', () => {
    it('strips hours, minutes, seconds, and milliseconds', () => {
      const { normalizeDate } = useDate()
      const ts = new Date(2024, 0, 15, 14, 30, 45, 500).getTime()
      const result = new Date(normalizeDate(ts))

      expect(result.getHours()).toBe(0)
      expect(result.getMinutes()).toBe(0)
      expect(result.getSeconds()).toBe(0)
      expect(result.getMilliseconds()).toBe(0)
    })

    it('preserves the date part (day/month/year)', () => {
      const { normalizeDate } = useDate()
      const original = new Date(2024, 5, 20, 12, 0, 0)
      const normalized = new Date(normalizeDate(original.getTime()))

      expect(normalized.getFullYear()).toBe(2024)
      expect(normalized.getMonth()).toBe(5)
      expect(normalized.getDate()).toBe(20)
    })
  })

  describe('getToday / getTomorrow / getYesterday', () => {
    it('getToday returns a midnight timestamp', () => {
      const { getToday } = useDate()
      const today = new Date(getToday())

      expect(today.getHours()).toBe(0)
      expect(today.getMinutes()).toBe(0)
      expect(today.getSeconds()).toBe(0)
    })

    it('getTomorrow is exactly one day after getToday', () => {
      const { getToday, getTomorrow } = useDate()
      expect(getTomorrow() - getToday()).toBe(ONE_DAY_MS)
    })

    it('getYesterday is exactly one day before getToday', () => {
      const { getToday, getYesterday } = useDate()
      expect(getToday() - getYesterday()).toBe(ONE_DAY_MS)
    })
  })

  describe('compareDates', () => {
    it('identifies today correctly', () => {
      const { compareDates, getToday } = useDate()
      const result = compareDates(getToday())

      expect(result.isToday).toBe(true)
      expect(result.isFuture).toBe(false)
      expect(result.isPast).toBe(false)
      expect(result.isTomorrow).toBe(false)
      expect(result.isYesterday).toBe(false)
    })

    it('identifies tomorrow correctly', () => {
      const { compareDates, getTomorrow } = useDate()
      const result = compareDates(getTomorrow())

      expect(result.isTomorrow).toBe(true)
      expect(result.isFuture).toBe(true)
      expect(result.isToday).toBe(false)
    })

    it('identifies yesterday correctly', () => {
      const { compareDates, getYesterday } = useDate()
      const result = compareDates(getYesterday())

      expect(result.isYesterday).toBe(true)
      expect(result.isPast).toBe(true)
      expect(result.isToday).toBe(false)
    })

    it('daysFromToday is 0 for today', () => {
      const { compareDates, getToday } = useDate()
      expect(compareDates(getToday()).daysFromToday).toBe(0)
    })

    it('daysFromToday is 1 for tomorrow', () => {
      const { compareDates, getTomorrow } = useDate()
      expect(compareDates(getTomorrow()).daysFromToday).toBe(1)
    })

    it('daysFromToday is -1 for yesterday', () => {
      const { compareDates, getYesterday } = useDate()
      expect(compareDates(getYesterday()).daysFromToday).toBe(-1)
    })

    it('isWithinDays returns true when within the window', () => {
      const { compareDates, getToday } = useDate()
      const threeDaysLater = getToday() + 3 * ONE_DAY_MS
      expect(compareDates(threeDaysLater).isWithinDays(5)).toBe(true)
    })

    it('isWithinDays returns false when outside the window', () => {
      const { compareDates, getToday } = useDate()
      const threeDaysLater = getToday() + 3 * ONE_DAY_MS
      expect(compareDates(threeDaysLater).isWithinDays(2)).toBe(false)
    })

    it('past dates have isPast true', () => {
      const { compareDates, getToday } = useDate()
      const lastWeek = getToday() - 7 * ONE_DAY_MS
      const result = compareDates(lastWeek)

      expect(result.isPast).toBe(true)
      expect(result.isFuture).toBe(false)
    })

    it('future dates have isFuture true', () => {
      const { compareDates, getToday } = useDate()
      const nextWeek = getToday() + 7 * ONE_DAY_MS
      const result = compareDates(nextWeek)

      expect(result.isFuture).toBe(true)
      expect(result.isPast).toBe(false)
    })
  })

  describe('formatDate', () => {
    it('accepts a Date object and returns a non-empty string', () => {
      const { formatDate } = useDate()
      const result = formatDate(new Date(2024, 0, 15))
      expect(result).toBeTruthy()
      expect(result).toContain('2024')
    })

    it('accepts a numeric timestamp', () => {
      const { formatDate } = useDate()
      const ts = new Date(2024, 0, 15).getTime()
      expect(formatDate(ts)).toContain('2024')
    })
  })

  describe('formatDateLong', () => {
    it('includes the full month name for en-US locale', () => {
      const { formatDateLong } = useDate()
      const result = formatDateLong(new Date(2024, 0, 15)) // January
      expect(result).toContain('January')
    })

    it('accepts a numeric timestamp', () => {
      const { formatDateLong } = useDate()
      const ts = new Date(2024, 0, 15).getTime()
      expect(formatDateLong(ts)).toContain('2024')
    })
  })

  describe('formatDateMedium', () => {
    it('returns a non-empty string for a valid date', () => {
      const { formatDateMedium } = useDate()
      const result = formatDateMedium(new Date(2024, 0, 15))
      expect(result).toBeTruthy()
      expect(result).toContain('2024')
    })
  })

  describe('getTodayString', () => {
    it('returns a non-empty formatted string', () => {
      const { getTodayString } = useDate()
      const result = getTodayString()
      expect(result).toBeTruthy()
      expect(typeof result).toBe('string')
    })
  })
})
