import { test, expect } from '@playwright/test'

/**
 * Tests for the authentication UI.
 * OTP delivery is never completed (Supabase is not called with a valid
 * address) — only the client-side flow is tested.
 */

const VALID_SEED =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'

test.describe('Sign in tab', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/auth')
    await page.getByRole('tab', { name: 'Sign in' }).click()
  })

  test('shows the email field and the send-code button', async ({ page }) => {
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

  test('enables the legacy seed login with a valid 12-word seed', async ({
    page
  }) => {
    await page
      .getByRole('button', { name: 'Using an older seed account?' })
      .click()

    const textarea = page.getByPlaceholder(
      'Enter your 12 words separated by spaces...'
    )
    const button = page.getByRole('button', { name: 'Sign in' }).last()

    await expect(button).toBeDisabled()

    await textarea.fill(VALID_SEED)
    await expect(button).toBeEnabled()
  })

  test('keeps the legacy seed login disabled with an incomplete seed', async ({
    page
  }) => {
    await page
      .getByRole('button', { name: 'Using an older seed account?' })
      .click()

    await page
      .getByPlaceholder('Enter your 12 words separated by spaces...')
      .fill('word1 word2 word3 word4 word5')

    await expect(page.getByRole('button', { name: 'Sign in' }).last()).toBeDisabled()
  })
})

test.describe('Create account tab', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/auth')
    await page.getByRole('tab', { name: 'Create account' }).click()
  })

  test('shows the email field and the send-code button', async ({ page }) => {
    await expect(page.getByPlaceholder('you@example.com')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Send code' })).toBeVisible()
  })

  test('has links to /terms and /privacy', async ({ page }) => {
    await expect(page.getByRole('link', { name: /terms/i })).toBeVisible()
    await expect(page.getByRole('link', { name: /privacy/i })).toBeVisible()
  })
})
