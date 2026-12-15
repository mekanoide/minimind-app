import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { enterApp, goToDocuments } from './helpers'

/**
 * Each built-in View owns one Document type. These flows capture in a View and
 * check the collection stays separate from the other Views.
 */
async function addTaskInColumn(page: Page, column: string, title: string): Promise<void> {
  const region = page.getByRole('region', { name: column })
  await region.getByRole('button', { name: 'Add document' }).click()
  const input = region.locator('input')
  await input.fill(title)
  await input.press('Enter')
}

test.describe('Views capture', () => {
  test('captures a Document on Documents and keeps it out of Journal', async ({ page }) => {
    await enterApp(page)
    await goToDocuments(page)

    const composer = page.locator('[contenteditable="true"]').first()
    await expect(composer).toBeVisible()
    await composer.click()
    await composer.fill('Captured from the Documents view')

    await expect(
      page.getByRole('main').getByText('Captured from the Documents view')
    ).toBeVisible({ timeout: 10_000 })

    await page.getByRole('link', { name: 'Journal', exact: true }).first().click()
    await expect(page).toHaveURL(/\/journal$/)
    await expect(
      page.getByText('Captured from the Documents view')
    ).toHaveCount(0)
  })

  test('focuses the capture bar with the n shortcut', async ({ page }) => {
    await enterApp(page)
    await goToDocuments(page)

    const documentsComposer = page.locator('[contenteditable="true"]').first()
    await page.keyboard.press('n')
    await expect(documentsComposer).toBeFocused()

    await page.getByRole('link', { name: 'Journal', exact: true }).first().click()

    const composer = page.locator('[contenteditable="true"]').first()
    await expect(composer).toBeVisible()

    await page.keyboard.press('n')

    await expect(composer).toBeFocused()
  })

  test('remembers the Documents layout across reloads', async ({ page }) => {
    await enterApp(page)
    await goToDocuments(page)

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

  test('captures a Task on Tasks without showing it in Documents', async ({
    page
  }) => {
    await enterApp(page)
    await page.goto('/tasks')

    await addTaskInColumn(page, 'Ideas', 'Untriaged task')

    const ideas = page.getByRole('region', { name: 'Ideas' })
    await expect(
      ideas.getByRole('button', { name: 'Untriaged task', exact: true })
    ).toBeVisible()

    await page.getByRole('link', { name: 'Documents', exact: true }).first().click()
    await expect(page).toHaveURL(/\/documents$/)
    await expect(
      page.getByText('Untriaged task', { exact: true })
    ).toHaveCount(0)
  })

  test('shows task metadata only on a Task page', async ({ page }) => {
    await enterApp(page)
    await page.goto('/tasks')
    await addTaskInColumn(page, 'Ready', 'Task with progress')

    await page
      .getByRole('region', { name: 'Ready' })
      .getByRole('button', { name: 'Task with progress', exact: true })
      .click()
    await expect(page).toHaveURL(/\/d\//)
    await expect(
      page.getByRole('button', { name: /^Status:/ })
    ).toBeVisible()

    await page.getByRole('button', { name: 'Back' }).click()
    await expect(page).toHaveURL(/\/tasks$/)

    await goToDocuments(page)
    const composer = page.locator('[contenteditable="true"]').first()
    await composer.click()
    await composer.fill('Body without progress')
    await page.getByPlaceholder('Title...').fill('Plain document')

    const title = page
      .getByRole('main')
      .getByRole('button', { name: 'Plain document', exact: true })
    await expect(title).toBeVisible({ timeout: 10_000 })
    await title.click()
    await expect(page).toHaveURL(/\/d\//)
    await expect(
      page.getByRole('button', { name: /^Status:/ })
    ).toHaveCount(0)
  })

  test('moves a Task between columns by dragging its card', async ({
    page
  }) => {
    await enterApp(page)
    await page.goto('/tasks')

    await addTaskInColumn(page, 'Ideas', 'Dragged card')
    const ideas = page.getByRole('region', { name: 'Ideas' })
    const ready = page.getByRole('region', { name: 'Ready' })

    // The whole card is the handle: grabbing the title is enough.
    await ideas
      .getByRole('button', { name: 'Dragged card', exact: true })
      .dragTo(ready)

    await expect(
      ready.getByRole('button', { name: 'Dragged card', exact: true })
    ).toBeVisible()
  })

  test('reorders cards inside a column and remembers the order', async ({
    page
  }) => {
    await enterApp(page)
    await page.goto('/tasks')

    const ideas = page.getByRole('region', { name: 'Ideas' })
    for (const title of ['First card', 'Second card']) {
      await addTaskInColumn(page, 'Ideas', title)
      await expect(
        ideas.getByRole('button', { name: title, exact: true })
      ).toBeVisible()
    }

    const first = ideas.getByRole('button', {
      name: 'First card',
      exact: true
    })
    const second = ideas.getByRole('button', {
      name: 'Second card',
      exact: true
    })

    // Newest first: Second sits above First. Drop First on Second's top edge.
    const target = await second.boundingBox()
    await first.hover()
    await page.mouse.down()
    await page.mouse.move(target!.x + target!.width / 2, target!.y + 2, {
      steps: 10
    })
    await page.mouse.up()

    await expect(ideas.locator('ul > li').first()).toContainText('First card')
    await expect(page).toHaveURL(/\/tasks$/)

    await page.waitForTimeout(500)
    await page.reload()

    await expect(
      page
        .getByRole('region', { name: 'Ideas' })
        .locator('ul > li')
        .first()
    ).toContainText('First card')
  })
})
