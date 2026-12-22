import { test, expect, type Page } from '@playwright/test'

/**
 * The theme-color meta carries the active space colour.
 *
 * Chrome uses it for the status bar of an installed web app and, where the
 * browser honours it, for the surrounding chrome in a tab. The value comes from
 * `--ui-primary`, which is a `var()` chain and has to be resolved through the
 * computed style.
 */

/** Every theme-color meta, in document order. */
async function themeColors(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    Array.from(
      document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
    ).map((meta) => meta.content)
  )
}

/** The primary colour as the UI resolves it, `var()` chains included. */
async function resolvedPrimary(page: Page): Promise<string> {
  return page.evaluate(() => {
    const probe = document.createElement('span')
    probe.style.cssText =
      'position:absolute;width:0;height:0;visibility:hidden;color:var(--ui-primary)'
    document.body.append(probe)
    const color = getComputedStyle(probe).color
    probe.remove()
    return color
  })
}

async function expectThemeColorMatchesPrimary(page: Page) {
  await expect
    .poll(async () => {
      const colors = await themeColors(page)
      const primary = await resolvedPrimary(page)
      return colors.length === 1 && colors[0] === primary
    })
    .toBe(true)
}

test.describe('theme-color follows the active space', () => {
  // The welcome screen (and its "Use offline" entry point) is what sets up a
  // local space, so this suite starts without the onboarding flag.
  test.use({ storageState: { cookies: [], origins: [] } })

  test.beforeEach(async ({ page }) => {
    await page.goto('/documents')
    await page.getByText('Accept', { exact: true }).click()
    await page.getByText('Use offline', { exact: true }).click()
    await expect(
      page
        .getByRole('button', { name: 'Select space', exact: true })
        .filter({ hasText: 'Life' })
    ).toBeVisible()
  })

  test('paints a single theme-color meta with the active space colour', async ({
    page
  }) => {
    await expectThemeColorMatchesPrimary(page)
  })

  test('repaints the meta when another space takes over', async ({ page }) => {
    await expect.poll(async () => (await themeColors(page)).length).toBe(1)
    const before = (await themeColors(page))[0]

    await page.getByRole('button', { name: 'Select space' }).first().click()

    // The selector is a dropdown on desktop; scope to its content so the list
    // rows and the footer action stay distinguishable.
    const switcher = page
      .locator('[data-slot="content"]')
      .filter({ hasText: 'New space' })
    await expect(switcher).toBeVisible()

    // The action lives in the switcher footer; the spaces themselves are list
    // entries, so the two cannot be told apart by their label alone.
    await switcher.locator('footer').getByRole('button', { name: 'New space' }).click()
    // Wait for the entry: clicking too early hits the footer action again.
    await expect(
      switcher.getByRole('button', { name: 'New space', exact: true })
    ).toHaveCount(2)
    await switcher
      .getByRole('button', { name: 'New space', exact: true })
      .first()
      .click()
    await expect(switcher).toBeHidden()

    await expect.poll(async () => (await themeColors(page))[0]).not.toBe(before)

    await expectThemeColorMatchesPrimary(page)
  })
})
