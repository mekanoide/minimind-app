import { expect } from 'vite-plus/test'

/**
 * Assertions shared by every migration test: a migration must not drop rows
 * or change their identity. They compare the before/after id sets and counts.
 */

export function expectIdsPreserved(
  expectedIds: readonly string[],
  actualIds: readonly string[]
): void {
  expect([...actualIds].sort()).toEqual([...expectedIds].sort())
}

export function expectCountsPreserved(
  expectedCount: number,
  actualCount: number
): void {
  expect(actualCount).toBe(expectedCount)
}
