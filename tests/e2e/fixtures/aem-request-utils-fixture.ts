import { test as base, request as playwrightRequest } from '@playwright/test'
import type { APIRequestContext } from '@playwright/test'
import { BASE_URL, aemPassword, aemUser } from '@utils/env-utils'

/** AEM mints a CSRF token here, and its filter rejects writes that arrive without one. */
const CSRF_TOKEN_PATH = '/libs/granite/csrf/token.json'

export interface AemRequestUtilsFixture {
  /** Authenticated REST context against the author. Worker scoped. */
  aemRequest: APIRequestContext
}

/**
 * Three AEM filters sit in front of every write, and each answers a failure with a bare
 * 403 that names nothing. Getting a REST context past all three takes four settings,
 * so they are spelled out here rather than discovered again from a stack trace.
 *
 *   storageState  Options omitted here fall back to the config's `use`, which sets
 *                 storageState. Inheriting the browser's session cookie makes AEM treat
 *                 the call as cookie-authenticated, on a session this context did not
 *                 create. Start from an explicitly empty jar.
 *   Referer       Sling's ReferrerFilter rejects a POST with an empty Referer when the
 *                 User-Agent looks like a browser, and this context inherits the Chrome
 *                 UA from the config's device preset. Logged as "Rejected empty referrer
 *                 header for POST request".
 *   CSRF-Token    Granite's CSRFFilter then rejects the same request for "empty CSRF
 *                 token". The token has to be minted by this identity and travel with
 *                 whatever cookies that mint issued.
 *   send always   Playwright only sends credentials after a 401 challenge by default,
 *                 and AEM answers an unauthenticated write with 403, so the challenge
 *                 never arrives and the request stays anonymous.
 */
export const aemRequestUtilsFixture = base.extend<NonNullable<unknown>, AemRequestUtilsFixture>({
  aemRequest: [
    async ({}, use) => {
      const httpCredentials = {
        username: aemUser(),
        password: aemPassword(),
        send: 'always' as const,
      }
      const referer = { Referer: BASE_URL }

      // A first context exists only to mint the token and collect the cookies AEM sets
      // alongside it, because extraHTTPHeaders are fixed when a context is created.
      const bootstrap = await playwrightRequest.newContext({
        baseURL: BASE_URL,
        storageState: { cookies: [], origins: [] },
        httpCredentials,
        extraHTTPHeaders: referer,
      })
      const response = await bootstrap.get(CSRF_TOKEN_PATH)
      const token = response.ok()
        ? ((await response.json()) as { token?: string }).token
        : undefined
      const storageState = await bootstrap.storageState()
      await bootstrap.dispose()

      if (!token) {
        throw new Error(
          `could not mint a CSRF token at ${CSRF_TOKEN_PATH} (HTTP ${response.status()}). ` +
            `Check E2E_AEM_USER / E2E_AEM_PASSWORD against ${BASE_URL}.`,
        )
      }

      const context = await playwrightRequest.newContext({
        baseURL: BASE_URL,
        storageState,
        httpCredentials,
        extraHTTPHeaders: { ...referer, 'CSRF-Token': token },
      })
      await use(context)
      await context.dispose()
    },
    { scope: 'worker' },
  ],
})
