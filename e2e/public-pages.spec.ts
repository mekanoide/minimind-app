import { test, expect } from '@playwright/test'

/**
 * Tests for public pages that do not require authentication.
 *
 * Playwright concepts used here:
 * - page.goto()             → navigate to a URL
 * - page.getByRole()        → locate elements by ARIA role (semantic, robust)
 * - page.getByText()        → locate by text content
 * - expect().toBeVisible()  → async assertion with auto-retry
 * - expect().toHaveURL()    → verify the current URL
 */

test.describe('Auth page', () => {
  test.beforeEach(async ({ page }) => {
    // beforeEach: runs before every test in this group
    await page.goto('/auth')
  })

  test('loads and shows the logo', async ({ page }) => {
    // getByRole('link') finds an <a> element with that aria-label
    await expect(page.getByRole('link', { name: /back/i })).toBeVisible()
  })

  test('shows both authentication tabs', async ({ page }) => {
    // getByRole('tab') locates elements with role="tab"
    await expect(page.getByRole('tab', { name: 'Login' })).toBeVisible()
    await expect(page.getByRole('tab', { name: 'New account' })).toBeVisible()
  })

  test('the Login tab is active by default', async ({ page }) => {
    // The Login tab is first in the tabs array → it should be active
    const loginTab = page.getByRole('tab', { name: 'Login' })
    await expect(loginTab).toHaveAttribute('aria-selected', 'true')
  })

  test('shows the seed phrase textarea', async ({ page }) => {
    // getByPlaceholder locates an element by its placeholder attribute
    await expect(
      page.getByPlaceholder('Enter your 12 words separated by spaces...')
    ).toBeVisible()
  })

  test('has links to /terms and /privacy', async ({ page }) => {
    // Navigate to the "New account" tab where the links live
    await page.getByRole('tab', { name: 'New account' }).click()

    await expect(page.getByRole('link', { name: /terms/i })).toBeVisible()
    await expect(page.getByRole('link', { name: /privacy/i })).toBeVisible()
  })
})

test.describe('Privacy page', () => {
  test('loads and shows content', async ({ page }) => {
    await page.goto('/privacy')

    // toHaveURL verifies the current URL matches the expected value
    await expect(page).toHaveURL('/privacy')
    await expect(page.getByRole('main')).toBeVisible()
  })
})

test.describe('Terms page', () => {
  test('loads and shows content', async ({ page }) => {
    await page.goto('/terms')

    await expect(page).toHaveURL('/terms')
    await expect(page.getByRole('main')).toBeVisible()
  })
})
