import type { APIRequestContext, Page } from '@playwright/test'
import { expect, test } from '@fixtures/fixtures'
import { CerosFlexDialogActions } from '@actions/ceros-flex-dialog-actions'
import { PageEditorActions } from '@actions/page-editor-actions'
import { DELIVERY_MODE } from '@constants/aem-constants'
import {
  COMPONENT_CLASS,
  EXPERIENCE_VIEWER,
  NOTICE,
  PUBLISHED_HOST,
  STORED_COPY_ROOT,
} from '@constants/ceros-flex-constants'
import { CEROS_EXPORT_ARCHIVE } from '@constants/paths'
import { TIMEOUTS } from '@constants/timeouts'
import { readNode } from '@utils/aem-rest-client'
import { BASE_URL, cerosFlexManifestUrl } from '@utils/env-utils'
import { TAGS } from '@utils/test-tags'

/**
 * Store and HTML Import copy an experience into the DAM, and the published page must
 * then render from AEM alone. Both write the same DAM folder, so each run checks its own.
 */
test.describe('Stored copies', { tag: [TAGS.cerosFlex, TAGS.dialog, TAGS.render] }, () => {
  test('Store fetches a copy into the DAM and the published page renders it offline', async ({
    page,
    editor,
    authoredPage,
    aemRequest,
  }) => {
    const dialog = editor.cerosFlexDialog
    const actions = CerosFlexDialogActions.for(dialog)

    await test.step('Fetch the experience in Store mode', async () => {
      await PageEditorActions.for(page).openComponentDialog(editor, authoredPage.componentPath)
      await actions.fetchStoredCopy(cerosFlexManifestUrl())
      await expect(dialog.successToast).toContainText(NOTICE.stored, { timeout: TIMEOUTS.LONG })
    })

    await test.step('Save the dialog without losing the copy', async () => {
      const { validation, save } = await actions.submitValidatedAndWaitForSave(
        authoredPage.componentPath,
      )
      expect(validation).toBe(200)
      expect(save).toBeLessThan(400)
    })

    await test.step('The component holds the copy and points at the DAM', async () => {
      const stored = await readNode(aemRequest, authoredPage.componentPath)
      expect(stored).toMatchObject({
        cerosMode: DELIVERY_MODE.store,
        manifestUrl: cerosFlexManifestUrl(),
        cerosPrefetchedManifestJson: expect.any(String),
        cerosPrefetchedAt: expect.any(String),
      })
      await expectFreshCopy(aemRequest, authoredPage.path, stored.cerosAssetReferences)
    })

    await test.step('The published page renders with only AEM reachable', async () => {
      await expectRendersFromAemOnly(page, authoredPage.path)
    })
  })

  test('Import unpacks an HTML export into the DAM and the published page renders it offline', async ({
    page,
    editor,
    authoredPage,
    aemRequest,
  }) => {
    const dialog = editor.cerosFlexDialog
    const actions = CerosFlexDialogActions.for(dialog)

    await test.step('Import the export in HTML Import mode', async () => {
      await PageEditorActions.for(page).openComponentDialog(editor, authoredPage.componentPath)
      await actions.importArchive(CEROS_EXPORT_ARCHIVE)
      await expect(dialog.successToast).toContainText(NOTICE.imported, { timeout: TIMEOUTS.LONG })
      // Done re-submits this hidden field, so an empty one would clear the copy.
      await expect(dialog.manifestUrlInput).toHaveValue(UNDER_STORED_COPY_ROOT)
    })

    await test.step('Save the dialog without losing the copy', async () => {
      expect(await actions.submitAndWaitForSave(authoredPage.componentPath)).toBeLessThan(400)
    })

    await test.step('The component holds the copy and points at the DAM', async () => {
      const stored = await readNode(aemRequest, authoredPage.componentPath)
      expect(stored).toMatchObject({
        cerosMode: DELIVERY_MODE.import,
        manifestUrl: expect.stringMatching(UNDER_STORED_COPY_ROOT),
        cerosPrefetchedManifestJson: expect.any(String),
        cerosPrefetchedAt: expect.any(String),
      })
      await expectFreshCopy(aemRequest, authoredPage.path, stored.cerosAssetReferences)
    })

    await test.step('The published page renders with only AEM reachable', async () => {
      await expectRendersFromAemOnly(page, authoredPage.path)
    })
  })
})

const UNDER_STORED_COPY_ROOT = new RegExp(`^${STORED_COPY_ROOT}`)

/** Every stored file was written after this test's page was created, both by AEM's clock. */
async function expectFreshCopy(
  request: APIRequestContext,
  pagePath: string,
  references: unknown,
): Promise<void> {
  const paths = references as string[]
  expect(paths.length).toBeGreaterThan(0)
  const page = await readNode(request, `${pagePath}/jcr:content`)
  const created = Date.parse(page['jcr:created'] as string)
  for (const path of paths) {
    expect(path).toMatch(UNDER_STORED_COPY_ROOT)
    const file = await readNode(request, `${path}/jcr:content`)
    expect(Date.parse(file['jcr:lastModified'] as string), path).toBeGreaterThanOrEqual(created)
  }
}

async function expectRendersFromAemOnly(page: Page, pagePath: string): Promise<void> {
  const aemOrigin = new URL(BASE_URL).origin
  const storedStatus = new Map<string, number>()
  const blocked: string[] = []
  await page.route('**/*', (route) => {
    const url = route.request().url()
    if (new URL(url).origin === aemOrigin) return route.continue()
    blocked.push(url)
    return route.abort('blockedbyclient')
  })
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname
    if (path.startsWith(STORED_COPY_ROOT)) storedStatus.set(path, response.status())
  })

  await page.goto(`${pagePath}.html?wcmmode=disabled`)

  const host = page.locator(PUBLISHED_HOST.fetch)
  await expect(host.locator(EXPERIENCE_VIEWER)).toBeVisible({ timeout: TIMEOUTS.MEDIUM })
  await expect(page.locator(COMPONENT_CLASS.placeholder)).toHaveCount(0)

  const manifestPath = (await host.getAttribute('data-flex-manifest-url')) ?? ''
  expect(manifestPath).toMatch(UNDER_STORED_COPY_ROOT)
  await expect.poll(() => storedStatus.get(manifestPath), { timeout: TIMEOUTS.MEDIUM }).toBe(200)
  // Anything the runtime still wanted from Ceros is requested after the manifest loads.
  // eslint-disable-next-line playwright/no-networkidle -- the absence of requests is the oracle
  await page.waitForLoadState('networkidle')
  expect([...storedStatus].filter(([, status]) => status >= 400)).toEqual([])
  expect(blocked).toEqual([])
}
