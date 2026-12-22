import { test, expect, type Page } from '@playwright/test'

/**
 * The favicon carries the active space colour.
 *
 * It broke once already: the head ends up with more than one `rel="icon"` link
 * after hydration, and only the first one was repainted, so the browser drew
 * the leftover `fill="currentColor"` — black — instead.
 */

/** Fill colour of every icon link, decoded from its data URI. */
async function faviconFills(page: Page): Promise<(string | null)[]> {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLLinkElement>("link[rel~='icon']")).map(
      (link) => {
        const href = link.getAttribute('href') ?? ''
        if (!href.startsWith('data:image/svg+xml,')) return null
        const svg = decodeURIComponent(href.slice(href.indexOf(',') + 1))
        return /fill="([^"]*)"/.exec(svg)?.[1] ?? null
      }
    )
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

test.describe('favicon follows the active space', () => {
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

  test('paints every icon link with the active space colour', async ({
    page
  }) => {
    await expect
      .poll(async () => {
        const fills = await faviconFills(page)
        const primary = await resolvedPrimary(page)
        return {
          links: fills.length,
          allMatchPrimary: fills.every((fill) => fill === primary),
          usesCurrentColor: fills.some((fill) => fill?.includes('currentColor'))
        }
      })
      .toEqual({ links: 2, allMatchPrimary: true, usesCurrentColor: false })
  })

  test('repaints the icon when another space takes over', async ({ page }) => {
    const before = await faviconFills(page)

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

    await expect
      .poll(async () => (await faviconFills(page))[0])
      .not.toBe(before[0])

    const fills = await faviconFills(page)
    const primary = await resolvedPrimary(page)
    expect(fills).toEqual([primary, primary])
  })
})
