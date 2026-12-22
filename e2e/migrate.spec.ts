import { test, expect } from '@playwright/test'

/**
 * Tests for the seed → email migration screen without a session.
 * The seed is never submitted to Supabase — only validation is exercised.
 */

const VALID_SEED =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'

test.describe('Migration page (no session)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/migrate')
  })

  test('starts by asking for the old seed phrase', async ({ page }) => {
    await expect(
      page.getByRole('heading', { name: 'Migrate your old account' })
    ).toBeVisible()
    await expect(
      page.getByPlaceholder('Enter your 12 words separated by spaces...')
    ).toBeVisible()
  })

  test('keeps the continue button disabled with an incomplete seed', async ({
    page
  }) => {
    await page
      .getByPlaceholder('Enter your 12 words separated by spaces...')
      .fill('word1 word2 word3 word4 word5')

    await expect(
      page.getByRole('button', { name: 'Continue with this account' })
    ).toBeDisabled()
  })

  test('enables the continue button with a valid seed', async ({ page }) => {
    await page
      .getByPlaceholder('Enter your 12 words separated by spaces...')
      .fill(VALID_SEED)

    await expect(
      page.getByRole('button', { name: 'Continue with this account' })
    ).toBeEnabled()
  })

  test('can continue later and return to the app', async ({ page }) => {
    await page.getByRole('button', { name: 'Continue later' }).click()
    await expect(page).toHaveURL('/documents')
  })
})
