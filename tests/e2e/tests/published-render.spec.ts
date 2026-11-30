import type { Locator, Page } from '@playwright/test'
import { expect, test } from '@fixtures/fixtures'
import { DELIVERY_MODE } from '@constants/aem-constants'
import { COMPONENT_CLASS, EXPERIENCE_VIEWER, PUBLISHED_HOST } from '@constants/ceros-flex-constants'
import { TIMEOUTS } from '@constants/timeouts'
import { configureComponent } from '@utils/aem-rest-client'
import { cerosFlexManifestUrl } from '@utils/env-utils'
import { TAGS } from '@utils/test-tags'

/**
 * The saved experience actually renders for a visitor. wcmmode=disabled is AEM's
 * "View as Published": the same template branch a publish instance runs. Configured over
 * REST because the dialog has its own specs; the subject here is render.
 *
 * Each mode fails differently and silently: fetch shows a "Fetch Failed" placeholder,
 * inline and embed leave an empty host when their script does not load.
 */
// Fetch and inline draw into the page (inline through an open shadow root, which
// locators pierce); embed draws into the iframe its script injects.
const CASES: { mode: string; viewer: (page: Page) => Locator }[] = [
  {
    mode: DELIVERY_MODE.fetch,
    viewer: (page) => page.locator(PUBLISHED_HOST.fetch).locator(EXPERIENCE_VIEWER),
  },
  {
    mode: DELIVERY_MODE.inline,
    viewer: (page) => page.locator(PUBLISHED_HOST.inline).locator(EXPERIENCE_VIEWER),
  },
  {
    mode: DELIVERY_MODE.embed,
    viewer: (page) => page.locator(PUBLISHED_HOST.embed).contentFrame().locator(EXPERIENCE_VIEWER),
  },
]

test.describe('Published render', { tag: [TAGS.cerosFlex, TAGS.render] }, () => {
  for (const { mode, viewer } of CASES) {
    test(`renders the experience in ${mode} mode`, async ({ page, authoredPage, aemRequest }) => {
      await configureComponent(aemRequest, authoredPage.componentPath, {
        cerosMode: mode,
        manifestUrl: cerosFlexManifestUrl(),
      })

      await page.goto(`${authoredPage.path}.html?wcmmode=disabled`)

      await expect(viewer(page)).toBeVisible({ timeout: TIMEOUTS.MEDIUM })
      await expect(page.locator(COMPONENT_CLASS.placeholder)).toHaveCount(0)
    })
  }
})
