// First, so .env populates process.env before env-utils below reads BASE_URL from it.
import 'dotenv/config'
import { defineConfig, devices } from '@playwright/test'
import { AUTH_STORAGE_STATE } from '@constants/paths'
import { CONFIG_TIMEOUTS, TIMEOUTS } from '@constants/timeouts'
import { BASE_URL } from '@utils/env-utils'

export { BASE_URL, TIMEOUTS }

/** The installed Google Chrome, not Playwright's bundled headless shell. */
const CHROME = {
  ...devices['Desktop Chrome'],
  channel: 'chrome',
  viewport: { width: 1920, height: 1080 },
} as const

export default defineConfig({
  testDir: './tests',
  // Global setup signs in once and writes the session; every context reuses it.
  globalSetup: require.resolve('./global-setup'),
  fullyParallel: false,
  // One local author instance. Concurrent editor sessions contend on the same JCR nodes.
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: [['html', { open: 'never' }], ['list']],
  timeout: CONFIG_TIMEOUTS.TEST,
  globalTimeout: CONFIG_TIMEOUTS.GLOBAL,
  use: {
    baseURL: BASE_URL,
    storageState: AUTH_STORAGE_STATE,
    deviceScaleFactor: 1,
    // A trace holds copies of AEM's own scripts, and CI reports in this repository are public.
    trace: process.env.CI ? 'off' : 'retain-on-failure',
    screenshot: 'only-on-failure',
    actionTimeout: CONFIG_TIMEOUTS.ACTION,
    navigationTimeout: CONFIG_TIMEOUTS.NAVIGATION,
  },
  projects: [{ name: 'aem-author', use: CHROME }],
  expect: { timeout: TIMEOUTS.SHORT_MEDIUM },
})
