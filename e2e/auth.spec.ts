import { test, expect } from '@playwright/test'

/**
 * Tests for the authentication UI.
 * OTP delivery is never completed (Supabase is not called with a valid
 * address) — only the client-side flow is tested.
 */

test.describe('Auth page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/auth')
  })

  test('shows a single email field and the send-code button', async ({
    page
  }) => {
    await expect(page.getByPlaceholder('you@example.com')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Send code' })).toBeVisible()
  })

  test('rejects an invalid email without advancing to the code step', async ({
    page
  }) => {
    await page.getByPlaceholder('you@example.com').fill('not-an-email')
    await page.getByRole('button', { name: 'Send code' }).click()

    // The client-side validation keeps the user on the email step.
    await expect(page.getByPlaceholder('you@example.com')).toBeVisible()
    await expect(page.getByPlaceholder('6-digit code')).toBeHidden()
  })

  test('offers migrating an old seed account', async ({ page }) => {
    await page
      .getByRole('button', { name: 'Migrate an old account' })
      .click()

    await expect(page).toHaveURL('/migrate')
    await expect(
      page.getByRole('heading', { name: 'Migrate your old account' })
    ).toBeVisible()
  })
})
