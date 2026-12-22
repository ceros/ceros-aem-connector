import { expect, test } from '@fixtures/fixtures'
import { CerosFlexDialogActions } from '@actions/ceros-flex-dialog-actions'
import { PageEditorActions } from '@actions/page-editor-actions'
import { NOTICE, PICKER_ENDPOINT } from '@constants/ceros-flex-constants'
import {
  CEROS_FLEX_EXPERIENCE_NAME,
  UNPUBLISHED_EXPERIENCE_NAME,
  cerosFlexManifestUrl,
} from '@utils/env-utils'
import { readNode } from '@utils/aem-rest-client'
import { TAGS } from '@utils/test-tags'

/**
 * The account-browse path: Browse lists the account's published experiences through the
 * Flex API, and picking one fills the URL field with its manifest. Its failures are
 * silent (an empty tree, or no Browse button at all), so only an end-to-end pick shows
 * them. The account comes from the fake Flex API; bootstrap-aem.sh points the author at it.
 */
test.describe('Experience picker', { tag: [TAGS.cerosFlex, TAGS.picker] }, () => {
  test('picks an experience from the account and stores its manifest', async ({
    page,
    editor,
    authoredPage,
    aemRequest,
  }) => {
    await PageEditorActions.for(page).openComponentDialog(editor, authoredPage.componentPath)
    const actions = CerosFlexDialogActions.for(editor.cerosFlexDialog)

    await test.step('The picker leaves out an unpublished experience', async () => {
      const { experiencePicker, cerosFlexDialog } = editor
      await cerosFlexDialog.browseButton.click()
      await experiencePicker.waitForOpen()
      // Both names match this search, which also opens the folder that holds them.
      await experiencePicker.searchInput.fill(CEROS_FLEX_EXPERIENCE_NAME)
      await expect(experiencePicker.experience(CEROS_FLEX_EXPERIENCE_NAME)).toBeVisible()
      await expect(experiencePicker.experience(UNPUBLISHED_EXPERIENCE_NAME)).toHaveCount(0)
    })

    await actions.pickExperience(editor.experiencePicker, CEROS_FLEX_EXPERIENCE_NAME)
    await expect(editor.cerosFlexDialog.manifestUrlInput).toHaveValue(cerosFlexManifestUrl())

    const { validation, save } = await actions.submitValidatedAndWaitForSave(
      authoredPage.componentPath,
    )
    expect(validation).toBe(200)
    expect(save).toBeLessThan(400)

    const stored = await readNode(aemRequest, authoredPage.componentPath)
    expect(stored).toMatchObject({ manifestUrl: cerosFlexManifestUrl() })
  })
})

/**
 * The dialog script's handling of a failed folder-tree load (502) and of the picker
 * reported off. The endpoints are faked in the browser, so no key or network is needed.
 */
test.describe('Experience picker failures', { tag: [TAGS.cerosFlex, TAGS.picker] }, () => {
  test('a failed experience load is reported, and no key hides Browse', async ({
    page,
    editor,
    authoredPage,
  }) => {
    const dialog = editor.cerosFlexDialog
    const editorActions = PageEditorActions.for(page)

    await test.step('Browse reports a failed load instead of doing nothing', async () => {
      await page.route(PICKER_ENDPOINT.config, (route) =>
        route.fulfill({ json: { enabled: true } }),
      )
      await page.route(PICKER_ENDPOINT.folderTree, (route) =>
        route.fulfill({ status: 502, json: { message: 'upstream error' } }),
      )
      await editorActions.openComponentDialog(editor, authoredPage.componentPath)

      await dialog.browseButton.click()

      await expect(dialog.errorToast).toContainText(NOTICE.experiencesFailed)
      await expect(editor.experiencePicker.root).toHaveCount(0)
      await expect(dialog.browseButton).toBeEnabled()
    })

    await test.step('With no key configured, Browse is not offered', async () => {
      await dialog.cancelButton.click()
      await dialog.waitForClosed()
      await page.unroute(PICKER_ENDPOINT.config)
      await page.route(PICKER_ENDPOINT.config, (route) =>
        route.fulfill({ json: { enabled: false } }),
      )
      const configRead = page.waitForResponse(PICKER_ENDPOINT.config)
      await editorActions.openComponentDialog(editor, authoredPage.componentPath)
      await configRead
      await dialog.waitForScriptRequestsSettled()

      await expect(dialog.manifestUrlInput).toBeVisible()
      await expect(dialog.browseButton).toHaveCount(0)
    })
  })
})
