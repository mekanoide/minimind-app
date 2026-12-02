import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

/**
 * Playwright storage state carries localStorage, not IndexedDB, so every test
 * context starts with an empty database. A completed onboarding with no Space
 * asks for onboarding again by design; "Use offline" creates the Default Space
 * and leaves the shell ready.
 */
export async function enterApp(page: Page): Promise<void> {
  await page.goto('/')

  const start = page.getByRole('button', { name: 'Use offline' })
  await start.click({ timeout: 5_000 }).catch(() => {})

  await expect(
    page.getByRole('link', { name: 'Cards', exact: true }).first()
  ).toHaveAttribute('aria-current', 'page')
}
