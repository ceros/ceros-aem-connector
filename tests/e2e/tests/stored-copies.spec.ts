import type { Page } from '@playwright/test'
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
 * Store and HTML Import both copy an experience into the DAM, so the published page
 * serves it from AEM rather than from Ceros. The copy is made by a background job
 * running as the connector's service user, which only a running author exercises.
 *
 * The render is checked with every host but AEM blocked in the browser. A viewer alone
 * would not prove the copy is used: its markup is rendered server side, so it appears
 * even when the browser goes on to fetch the experience from Ceros. The request log
 * does prove it.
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
      // The page is new to this test, so a bundle on it was written by this run's job.
      const stored = await readNode(aemRequest, authoredPage.componentPath)
      expect(stored).toMatchObject({
        cerosMode: DELIVERY_MODE.store,
        manifestUrl: cerosFlexManifestUrl(),
        cerosPrefetchedManifestJson: expect.any(String),
        cerosPrefetchedAt: expect.any(String),
      })
      expectStoredAssets(stored.cerosAssetReferences)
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
      // The dialog copies the job's DAM manifest path into its hidden URL field, so
      // that Done re-submits it instead of clearing it.
      await expect(dialog.manifestUrlInput).toHaveValue(new RegExp(`^${STORED_COPY_ROOT}`))
    })

    await test.step('Save the dialog without losing the copy', async () => {
      expect(await actions.submitAndWaitForSave(authoredPage.componentPath)).toBeLessThan(400)
    })

    await test.step('The component holds the copy and points at the DAM', async () => {
      const stored = await readNode(aemRequest, authoredPage.componentPath)
      expect(stored).toMatchObject({
        cerosMode: DELIVERY_MODE.import,
        manifestUrl: expect.stringMatching(new RegExp(`^${STORED_COPY_ROOT}`)),
        cerosPrefetchedManifestJson: expect.any(String),
        cerosPrefetchedAt: expect.any(String),
      })
      expectStoredAssets(stored.cerosAssetReferences)
    })

    await test.step('The published page renders with only AEM reachable', async () => {
      await expectRendersFromAemOnly(page, authoredPage.path)
    })
  })
})

function expectStoredAssets(references: unknown): void {
  const paths = references as string[]
  expect(paths.length).toBeGreaterThan(0)
  for (const reference of paths) expect(reference.startsWith(STORED_COPY_ROOT)).toBe(true)
}

async function expectRendersFromAemOnly(page: Page, pagePath: string): Promise<void> {
  const aemOrigin = new URL(BASE_URL).origin
  const requested: string[] = []
  const blocked: string[] = []
  await page.route('**/*', (route) => {
    const url = route.request().url()
    if (new URL(url).origin === aemOrigin) {
      requested.push(new URL(url).pathname)
      return route.continue()
    }
    blocked.push(url)
    return route.abort('blockedbyclient')
  })

  await page.goto(`${pagePath}.html?wcmmode=disabled`)

  const host = page.locator(PUBLISHED_HOST.fetch)
  await expect(host.locator(EXPERIENCE_VIEWER)).toBeVisible({ timeout: TIMEOUTS.MEDIUM })
  await expect(page.locator(COMPONENT_CLASS.placeholder)).toHaveCount(0)

  const manifestPath = await host.getAttribute('data-flex-manifest-url')
  expect(manifestPath?.startsWith(STORED_COPY_ROOT)).toBe(true)
  // The runtime loading the stored manifest is the point after which it would reach
  // for any asset it still needed from Ceros.
  await expect
    .poll(() => requested.includes(manifestPath ?? ''), { timeout: TIMEOUTS.MEDIUM })
    .toBe(true)
  expect(blocked).toEqual([])
}
