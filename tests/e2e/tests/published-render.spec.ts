import type { Locator, Page } from '@playwright/test'
import { expect, test } from '@fixtures/fixtures'
import { DELIVERY_MODE } from '@constants/aem-constants'
import { COMPONENT_CLASS, EXPERIENCE_VIEWER, PUBLISHED_HOST } from '@constants/ceros-flex-constants'
import { TIMEOUTS } from '@constants/timeouts'
import { addComponent, configureComponent, readNode } from '@utils/aem-rest-client'
import { cerosFlexExperienceUrl, cerosFlexManifestUrl } from '@utils/env-utils'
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

const MISSING_MANIFEST_URL = `${cerosFlexExperienceUrl()}-does-not-exist/manifest.v1.json`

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

  test('renders one component of each mode on the same page', async ({
    page,
    authoredPage,
    aemRequest,
  }) => {
    for (const { mode } of CASES) {
      const component = await addComponent(aemRequest, authoredPage.path, `cerosflex_${mode}`)
      await configureComponent(aemRequest, component, {
        cerosMode: mode,
        manifestUrl: cerosFlexManifestUrl(),
      })
    }

    await page.goto(`${authoredPage.path}.html?wcmmode=disabled`)

    for (const { viewer } of CASES) {
      await expect(viewer(page)).toBeVisible({ timeout: TIMEOUTS.MEDIUM })
    }
  })

  test('fetch mode says so when the experience is not there', async ({
    page,
    authoredPage,
    aemRequest,
  }) => {
    await configureComponent(aemRequest, authoredPage.componentPath, {
      cerosMode: DELIVERY_MODE.fetch,
      manifestUrl: MISSING_MANIFEST_URL,
    })

    await page.goto(`${authoredPage.path}.html?wcmmode=disabled`)

    await expect(page.locator(COMPONENT_CLASS.placeholder)).toContainText('Fetch Failed')
  })

  test('inline mode refuses to save an experience that is not there', async ({
    authoredPage,
    aemRequest,
  }) => {
    // AEM's refusal does not give the reason, so save a real experience first: that shows the
    // connector trusts this domain, and only the missing experience is left to refuse.
    await configureComponent(aemRequest, authoredPage.componentPath, {
      cerosMode: DELIVERY_MODE.inline,
      manifestUrl: cerosFlexManifestUrl(),
    })

    await expect(
      configureComponent(aemRequest, authoredPage.componentPath, {
        cerosMode: DELIVERY_MODE.inline,
        manifestUrl: MISSING_MANIFEST_URL,
      }),
    ).rejects.toThrow(/configure failed/)

    const stored = await readNode(aemRequest, authoredPage.componentPath)
    expect(stored).toHaveProperty('manifestUrl', cerosFlexManifestUrl())
  })
})
