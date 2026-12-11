import { test, expect } from '@playwright/test'
import { enterApp } from './helpers'

test.describe('Views shell', () => {
  test('navigates between Home and the three built-in Views', async ({ page }) => {
    await enterApp(page)

    for (const name of ['Home', 'Documents', 'Feed', 'Board']) {
      await expect(page.getByRole('link', { name, exact: true }).first()).toBeVisible()
    }

    await page.getByRole('link', { name: 'Documents', exact: true }).first().click()
    await expect(page).toHaveURL(/\/documents$/)

    await page.getByRole('link', { name: 'Feed', exact: true }).first().click()
    await expect(page).toHaveURL(/\/feed$/)

    await page.getByRole('link', { name: 'Board', exact: true }).first().click()
    await expect(page).toHaveURL(/\/board$/)
  })

  test('redirects the old Tasks route to Board', async ({ page }) => {
    await enterApp(page)

    await page.goto('/tasks')
    await expect(page).toHaveURL(/\/board$/)
  })

  test('redirects the old Flow route to Feed', async ({ page }) => {
    await enterApp(page)

    await page.goto('/flow')
    await expect(page).toHaveURL(/\/feed$/)
  })

  test('does not bring back the v5 pages', async ({ page }) => {
    await enterApp(page)

    for (const name of ['Notes', 'Lists', 'Journal']) {
      await expect(page.getByRole('link', { name, exact: true })).toHaveCount(0)
    }
  })
})
