import { chromium, request as playwrightRequest } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { AUTH_STORAGE_STATE } from '@constants/paths'
import { TIMEOUTS } from '@constants/timeouts'
import { BASE_URL, aemPassword, aemUser, cerosEnv, cerosFlexManifestUrl } from '@utils/env-utils'
import { startFakeFlexApi } from '@utils/fake-flex-api'

/**
 * Fail fast if the author is unreachable, then sign in once and persist the session to
 * AUTH_STORAGE_STATE. Browser contexts reuse it via `storageState`; the REST fixture
 * loads the same file, so nothing logs in per test.
 *
 * Also runs the fake Flex API for the experience picker; the returned function stops it.
 */
export default async function globalSetup(): Promise<() => Promise<void>> {
  await assertAuthorReachable()
  await assertExperienceOnline()

  // Installed Google Chrome, matching the project's channel. Launching plain chromium here
  // would need Playwright's bundled shell downloaded for one login.
  const browser = await chromium.launch({ channel: 'chrome' })
  const context = await browser.newContext({ baseURL: BASE_URL })
  const page = await context.newPage()

  await page.goto('/libs/granite/core/content/login.html')
  await page.locator('#username').fill(aemUser())
  await page.locator('#password').fill(aemPassword())
  await page.locator('#submit-button').click()
  // The projects console is the post-login landing page; waiting on it proves the
  // credentials were accepted rather than that the form merely submitted.
  await page.waitForURL(/\/(projects|sites|aem\/start)\.html/, { timeout: TIMEOUTS.LONG })

  fs.mkdirSync(path.dirname(AUTH_STORAGE_STATE), { recursive: true })
  await context.storageState({ path: AUTH_STORAGE_STATE })
  await browser.close()

  await assertSessionWorks()
  await suppressEditorOnboarding()

  return startFakeFlexApi()
}

/**
 * Turn off the page editor's onboarding overlay for this user.
 *
 * It renders over the canvas and swallows pointer events, so the first click on a
 * component times out while the component itself is plainly visible underneath: the
 * failure reads like a slow canvas rather than a modal. Writing the preference is what
 * AEM itself does when an author dismisses it.
 *
 * The preference name carries an AEM version suffix, so a future SDK may render an
 * overlay this does not cover. Best effort by design; EditorCanvas dismisses whatever is
 * still on screen.
 */
async function suppressEditorOnboarding(): Promise<void> {
  const context = await playwrightRequest.newContext({
    baseURL: BASE_URL,
    storageState: { cookies: [], origins: [] },
    httpCredentials: { username: aemUser(), password: aemPassword(), send: 'always' },
    extraHTTPHeaders: { Referer: BASE_URL },
  })
  try {
    const me = await context.get('/libs/granite/security/currentuser.json')
    if (!me.ok()) return
    const { home } = (await me.json()) as { home?: string }
    if (!home) return
    await context.post(`${home}/preferences`, {
      form: {
        'cq.authoring.editor.page.showOnboarding62': 'false',
        'cq.authoring.editor.page.showOnboarding62@TypeHint': 'Boolean',
      },
    })
  } finally {
    await context.dispose()
  }
}

async function assertAuthorReachable(): Promise<void> {
  let detail: string
  try {
    const response = await fetch(`${BASE_URL}/libs/granite/core/content/login.html`, {
      signal: AbortSignal.timeout(TIMEOUTS.BRIEF),
    })
    if (response.ok) return
    detail = `responded ${response.status}`
  } catch (error) {
    detail = error instanceof Error ? error.message : String(error)
  }

  throw new Error(
    `AEM author is not reachable at ${BASE_URL} (${detail}).\n` +
      `Start the author first, or point BASE_URL elsewhere.`,
  )
}

/** Without the test experience, AEM refuses the saves with a 409 that looks like its own fault. */
async function assertExperienceOnline(): Promise<void> {
  const url = cerosFlexManifestUrl()
  let detail: string
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUTS.MEDIUM) })
    if (response.ok) return
    detail = `responded ${response.status}`
  } catch (error) {
    detail = error instanceof Error ? error.message : String(error)
  }

  throw new Error(
    `The Ceros test experience is not available at ${url} (${detail}).\n` +
      `The cause is the Ceros "${cerosEnv()}" environment, not the connector or AEM.`,
  )
}

/**
 * A saved cookie jar is not the same as an authenticated session: AEM serves the login
 * page with 200 to an anonymous caller, so a stale session would surface later as an
 * unexplained empty canvas. Prove it with a call only an authenticated user can make.
 */
async function assertSessionWorks(): Promise<void> {
  const context = await playwrightRequest.newContext({
    baseURL: BASE_URL,
    storageState: AUTH_STORAGE_STATE,
  })
  try {
    const response = await context.get('/libs/granite/security/currentuser.json')
    const body = response.ok() ? ((await response.json()) as { authorizableId?: string }) : null
    if (!body?.authorizableId || body.authorizableId === 'anonymous') {
      throw new Error(
        `signed in as "${body?.authorizableId ?? 'unknown'}" (HTTP ${response.status()}). ` +
          `Check E2E_AEM_USER / E2E_AEM_PASSWORD.`,
      )
    }
  } finally {
    await context.dispose()
  }
}
