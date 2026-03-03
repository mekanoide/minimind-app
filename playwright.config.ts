import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',

  // Run tests in each file in parallel
  fullyParallel: true,

  // Fail if any test is accidentally marked with .only in CI
  forbidOnly: !!process.env.CI,

  // Retries only in CI to avoid hiding flakiness locally
  retries: process.env.CI ? 2 : 0,

  // HTML reporter: generates a visual report in playwright-report/
  reporter: 'html',

  use: {
    // Base URL — used in page.goto('/auth') etc.
    baseURL: 'https://localhost:3003',

    // The dev server uses HTTPS with a self-signed cert
    ignoreHTTPSErrors: true,

    // Save traces on first retry to help debug failures
    trace: 'on-first-retry',

    // Capture screenshots only on failure
    screenshot: 'only-on-failure',

    // storageState: pre-loads localStorage/cookies before the app starts.
    // Here we use it to mark onboarding as completed and skip the overlay.
    // This same mechanism is used to persist auth sessions (tokens, cookies, etc.)
    storageState: 'e2e/storage-state.json'
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] }
    }
  ],

  webServer: {
    command: 'pnpm dev',
    url: 'https://localhost:3003',
    ignoreHTTPSErrors: true,
    // Reuse the existing server if already running locally (much faster)
    reuseExistingServer: !process.env.CI
  }
})
