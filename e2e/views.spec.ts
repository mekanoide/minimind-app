import { test, expect } from '@playwright/test'
import { enterApp } from './helpers'

/**
 * The capture bar is the only capture point (ADR-0004) and it lives on every
 * View. These flows exercise the same Document through Cards and Flow.
 */
test.describe('Views capture', () => {
  test('captures on Cards and reads the Document in Flow', async ({ page }) => {
    await enterApp(page)

    const composer = page.locator('[contenteditable="true"]').first()
    await expect(composer).toBeVisible()
    await composer.click()
    await composer.fill('Captured from the Cards view')

    await expect(
      page.getByRole('main').getByText('Captured from the Cards view')
    ).toBeVisible({ timeout: 10_000 })

    await page.getByRole('link', { name: 'Flow', exact: true }).first().click()
    await expect(
      page.getByRole('link', { name: 'Flow', exact: true }).first()
    ).toHaveAttribute('aria-current', 'page')
    await expect(page.getByText('Captured from the Cards view')).toBeVisible()
  })

  test('focuses the capture bar with the n shortcut', async ({ page }) => {
    await enterApp(page)

    const cardsComposer = page.locator('[contenteditable="true"]').first()
    await page.keyboard.press('n')
    await expect(cardsComposer).toBeFocused()

    await page.getByRole('link', { name: 'Flow', exact: true }).first().click()

    const composer = page.locator('[contenteditable="true"]').first()
    await expect(composer).toBeVisible()

    await page.keyboard.press('n')

    await expect(composer).toBeFocused()
  })

  test('remembers the Cards layout across reloads', async ({ page }) => {
    await enterApp(page)

    await page.getByRole('button', { name: 'List', exact: true }).click()
    await expect(
      page.getByRole('button', { name: 'List', exact: true })
    ).toHaveAttribute('aria-pressed', 'true')

    // The preference is written to IndexedDB after the toggle updates.
    await page.waitForTimeout(500)
    await page.reload()

    await expect(
      page.getByRole('button', { name: 'List', exact: true })
    ).toHaveAttribute('aria-pressed', 'true')
  })

  test('turns a Document into a task from the editor menu', async ({ page }) => {
    await enterApp(page)

    const composer = page.locator('[contenteditable="true"]').first()
    await composer.click()
    await composer.fill('Body for the task')
    await page.getByPlaceholder('Title...').fill('E2E task')

    const title = page
      .getByRole('main')
      .getByRole('button', { name: 'E2E task', exact: true })
    await expect(title).toBeVisible({ timeout: 10_000 })
    await title.click()

    await expect(page).toHaveURL(/\/d\//)

    await page.getByRole('button', { name: 'Open menu' }).click()
    await page.getByRole('menuitem', { name: 'Pending', exact: true }).click()

    // The status write is async; let it reach IndexedDB before the reload.
    await page.waitForTimeout(500)
    await page.goto('/tasks')
    await expect(
      page.getByRole('link', { name: 'Tasks', exact: true }).first()
    ).toHaveAttribute('aria-current', 'page')
    await expect(
      page.getByRole('main').getByRole('button', { name: 'E2E task', exact: true })
    ).toBeVisible()
  })
})
