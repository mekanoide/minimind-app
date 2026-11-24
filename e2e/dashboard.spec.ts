import { test, expect } from '@playwright/test'

test.describe('Dashboard', () => {
  test('is the only content destination in the navigation', async ({ page }) => {
    await page.goto('/')

    await expect(
      page.getByRole('heading', { name: 'All content' })
    ).toBeVisible()
    await expect(
      page.getByRole('link', { name: 'All content' }).first()
    ).toBeVisible()

    for (const name of ['Notes', 'Tasks', 'Lists', 'Journal']) {
      await expect(page.getByRole('link', { name })).toHaveCount(0)
    }
  })

  test('keeps the legacy pages reachable by URL', async ({ page }) => {
    await page.goto('/notes')

    await expect(page.getByRole('heading', { name: 'Notes' })).toBeVisible()
  })
})
