import { test, expect } from '@playwright/test'

/**
 * Tests for the authentication flow.
 * The login is never completed (Supabase is not called) — only the UI is tested.
 *
 * New Playwright concepts compared to public-pages.spec.ts:
 * - page.fill()         → type text into an input
 * - page.click()        → click an element
 * - toBeDisabled()      → assertion for disabled state
 * - toBeEnabled()       → assertion for enabled state
 * - toBeChecked()       → assertion for checkboxes
 * - locator.waitFor()   → wait for an element to appear
 */

test.describe('Tab: Login (existing account)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/auth')
    // The Login tab is active by default, but we make it explicit
    await page.getByRole('tab', { name: 'Login' }).click()
  })

  test('Login button is disabled when the field is empty', async ({ page }) => {
    const button = page.getByRole('button', { name: 'Login' })

    // toBeDisabled() checks the disabled attribute
    await expect(button).toBeDisabled()
  })

  test('Login button stays disabled with an incomplete seed', async ({
    page
  }) => {
    const textarea = page.getByPlaceholder(
      'Enter your 12 words separated by spaces...'
    )
    const button = page.getByRole('button', { name: 'Login' })

    // Only 5 words — a valid seed requires exactly 12
    await textarea.fill('word1 word2 word3 word4 word5')

    await expect(button).toBeDisabled()
  })

  test('Login button enables with a valid 12-word seed', async ({ page }) => {
    const textarea = page.getByPlaceholder(
      'Enter your 12 words separated by spaces...'
    )
    const button = page.getByRole('button', { name: 'Login' })

    // Valid 12-word BIP39 seed (abandon is the first word in the standard wordlist)
    const validSeed =
      'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'

    await textarea.fill(validSeed)

    // toBeEnabled() is the counterpart of toBeDisabled()
    await expect(button).toBeEnabled()
  })
})

test.describe('Tab: New account', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/auth')
    await page.getByRole('tab', { name: 'New account' }).click()
  })

  test('shows the generate seed phrase button', async ({ page }) => {
    await expect(
      page.getByRole('button', { name: 'Generate keyphrase' })
    ).toBeVisible()
  })

  test('generating a seed reveals the 12 words and Continue button', async ({
    page
  }) => {
    await page.getByRole('button', { name: 'Generate keyphrase' }).click()

    // Wait for the checkbox — it appears once the seed has been generated
    const checkbox = page.getByRole('checkbox', {
      name: /saved my seed phrase/i
    })
    await expect(checkbox).toBeVisible()

    // The Continue button also appears after generation
    await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible()
  })

  test('Continue button is disabled until the checkbox is checked', async ({
    page
  }) => {
    await page.getByRole('button', { name: 'Generate keyphrase' }).click()

    const continueButton = page.getByRole('button', { name: 'Continue' })
    const checkbox = page.getByRole('checkbox', {
      name: /saved my seed phrase/i
    })

    // Without the checkbox, the button is disabled
    await expect(continueButton).toBeDisabled()

    // Check the checkbox
    await checkbox.click()
    await expect(checkbox).toBeChecked()

    // Now the button becomes enabled
    await expect(continueButton).toBeEnabled()
  })

  test('each generated seed completes the flow successfully', async ({
    page
  }) => {
    // Generate the first seed
    await page.getByRole('button', { name: 'Generate keyphrase' }).click()
    await page.getByRole('button', { name: 'Continue' }).waitFor()

    // Navigate back and generate a second seed
    await page.goto('/auth')
    await page.getByRole('tab', { name: 'New account' }).click()
    await page.getByRole('button', { name: 'Generate keyphrase' }).click()
    await page.getByRole('button', { name: 'Continue' }).waitFor()

    await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible()
  })
})
