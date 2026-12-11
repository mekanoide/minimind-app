import { test, expect } from '@playwright/test'
import { enterApp, goToDocuments } from './helpers'

/**
 * The capture bar is the only capture point (ADR-0004) and it lives on every
 * View. These flows exercise the same Document through Documents and Feed.
 */
test.describe('Views capture', () => {
  test('captures on Documents and reads the Document in Feed', async ({ page }) => {
    await enterApp(page)
    await goToDocuments(page)

    const composer = page.locator('[contenteditable="true"]').first()
    await expect(composer).toBeVisible()
    await composer.click()
    await composer.fill('Captured from the Documents view')

    await expect(
      page.getByRole('main').getByText('Captured from the Documents view')
    ).toBeVisible({ timeout: 10_000 })

    await page.getByRole('link', { name: 'Feed', exact: true }).first().click()
    await expect(page).toHaveURL(/\/feed$/)
    await expect(page.getByText('Captured from the Documents view')).toBeVisible()
  })

  test('focuses the capture bar with the n shortcut', async ({ page }) => {
    await enterApp(page)
    await goToDocuments(page)

    const documentsComposer = page.locator('[contenteditable="true"]').first()
    await page.keyboard.press('n')
    await expect(documentsComposer).toBeFocused()

    await page.getByRole('link', { name: 'Feed', exact: true }).first().click()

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

  test('shows a Document without status in the No status column', async ({
    page
  }) => {
    await enterApp(page)
    await goToDocuments(page)

    const composer = page.locator('[contenteditable="true"]').first()
    await composer.click()
    await composer.fill('Body without status')
    await page.getByPlaceholder('Title...').fill('Untriaged document')

    await expect(
      page
        .getByRole('main')
        .getByRole('button', { name: 'Untriaged document', exact: true })
    ).toBeVisible({ timeout: 10_000 })

    await page.goto('/board')
    const noStatus = page.getByRole('region', { name: 'No status' })
    await expect(
      noStatus.getByRole('button', { name: 'Untriaged document', exact: true })
    ).toBeVisible()
  })

  test('turns a Document into a task from the editor menu', async ({ page }) => {
    await enterApp(page)
    await goToDocuments(page)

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
    await page.getByRole('menuitem', { name: 'To do', exact: true }).click()

    // The status write is async; let it reach IndexedDB before the reload.
    await page.waitForTimeout(500)
    await page.goto('/board')
    await expect(page).toHaveURL(/\/board$/)
    await expect(
      page.getByRole('main').getByRole('button', { name: 'E2E task', exact: true })
    ).toBeVisible()
  })

  test('moves a Document between columns by dragging its card', async ({
    page
  }) => {
    await enterApp(page)
    await goToDocuments(page)

    const composer = page.locator('[contenteditable="true"]').first()
    await composer.click()
    await composer.fill('Body for the dragged card')
    await page.getByPlaceholder('Title...').fill('Dragged card')

    await expect(
      page
        .getByRole('main')
        .getByRole('button', { name: 'Dragged card', exact: true })
    ).toBeVisible({ timeout: 10_000 })

    await page.goto('/board')
    const inbox = page.getByRole('region', { name: 'No status' })
    const todo = page.getByRole('region', { name: 'To do' })

    // The whole card is the handle: grabbing the title is enough.
    await inbox
      .getByRole('button', { name: 'Dragged card', exact: true })
      .dragTo(todo)

    await expect(
      todo.getByRole('button', { name: 'Dragged card', exact: true })
    ).toBeVisible()
  })

  test('reorders cards inside a column and remembers the order', async ({
    page
  }) => {
    await enterApp(page)
    await goToDocuments(page)

    const composer = page.locator('[contenteditable="true"]').first()
    for (const title of ['First card', 'Second card']) {
      await composer.click()
      await composer.fill(`Body for ${title}`)
      await page.getByPlaceholder('Title...').fill(title)
      await expect(
        page
          .getByRole('main')
          .getByRole('button', { name: title, exact: true })
      ).toBeVisible({ timeout: 10_000 })
      // The composer keeps editing the same draft until it is closed.
      await page.getByRole('button', { name: 'Close', exact: true }).click()
    }

    await page.goto('/board')
    const inbox = page.getByRole('region', { name: 'No status' })
    const first = inbox.getByRole('button', {
      name: 'First card',
      exact: true
    })
    const second = inbox.getByRole('button', {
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

    await expect(inbox.locator('ul > li').first()).toContainText('First card')
    await expect(page).toHaveURL(/\/board$/)

    await page.waitForTimeout(500)
    await page.reload()

    await expect(
      page
        .getByRole('region', { name: 'No status' })
        .locator('ul > li')
        .first()
    ).toContainText('First card')
  })
})
