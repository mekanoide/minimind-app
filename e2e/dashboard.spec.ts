import { test, expect } from '@playwright/test'
import { enterApp } from './helpers'

test.describe('Views shell', () => {
  test('navigates between Notifications and the three built-in Views', async ({ page }) => {
    await enterApp(page)

    for (const name of ['Notifications', 'Documents', 'Journal', 'Tasks']) {
      await expect(page.getByRole('link', { name, exact: true }).first()).toBeVisible()
    }

    await page.getByRole('link', { name: 'Documents', exact: true }).first().click()
    await expect(page).toHaveURL(/\/documents$/)

    await page.getByRole('link', { name: 'Journal', exact: true }).first().click()
    await expect(page).toHaveURL(/\/journal$/)

    await page.getByRole('link', { name: 'Tasks', exact: true }).first().click()
    await expect(page).toHaveURL(/\/tasks$/)
  })

  test('redirects the root, Feed and Board routes', async ({ page }) => {
    await enterApp(page)

    await page.goto('/')
    await expect(page).toHaveURL(/\/documents$/)

    await page.goto('/feed')
    await expect(page).toHaveURL(/\/journal$/)

    await page.goto('/board')
    await expect(page).toHaveURL(/\/tasks$/)
  })

  test('does not bring back the v5 pages or old View names', async ({ page }) => {
    await enterApp(page)

    for (const name of ['Notes', 'Lists']) {
      await expect(page.getByRole('link', { name, exact: true })).toHaveCount(0)
    }
    for (const name of ['Feed', 'Board']) {
      await expect(page.getByRole('link', { name, exact: true })).toHaveCount(0)
    }
  })
})
