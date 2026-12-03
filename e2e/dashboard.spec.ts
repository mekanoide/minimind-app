import { test, expect } from '@playwright/test'
import { enterApp } from './helpers'

test.describe('Views shell', () => {
  test('navigates between the three built-in Views', async ({ page }) => {
    await enterApp(page)

    for (const name of ['Cards', 'Flow', 'Board']) {
      await expect(page.getByRole('link', { name, exact: true }).first()).toBeVisible()
    }

    await page.getByRole('link', { name: 'Flow', exact: true }).first().click()
    await expect(page).toHaveURL(/\/flow$/)
    await expect(
      page.getByRole('link', { name: 'Flow', exact: true }).first()
    ).toHaveAttribute('aria-current', 'page')

    await page.getByRole('link', { name: 'Board', exact: true }).first().click()
    await expect(page).toHaveURL(/\/board$/)
    await expect(
      page.getByRole('link', { name: 'Board', exact: true }).first()
    ).toHaveAttribute('aria-current', 'page')
  })

  test('redirects the old Tasks route to Board', async ({ page }) => {
    await enterApp(page)

    await page.goto('/tasks')
    await expect(page).toHaveURL(/\/board$/)
    await expect(
      page.getByRole('link', { name: 'Board', exact: true }).first()
    ).toHaveAttribute('aria-current', 'page')
  })

  test('does not bring back the v5 pages', async ({ page }) => {
    await enterApp(page)

    for (const name of ['Notes', 'Lists', 'Journal']) {
      await expect(page.getByRole('link', { name, exact: true })).toHaveCount(0)
    }
  })
})
