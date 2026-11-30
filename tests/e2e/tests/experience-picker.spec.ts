import { expect, test } from '@fixtures/fixtures'
import { CerosFlexDialogActions } from '@actions/ceros-flex-dialog-actions'
import { PageEditorActions } from '@actions/page-editor-actions'
import { CEROS_FLEX_EXPERIENCE_NAME, cerosApiKey, cerosFlexManifestUrl } from '@utils/env-utils'
import { readNode } from '@utils/aem-rest-client'
import { TAGS } from '@utils/test-tags'

/**
 * The account-browse path: Browse lists the account's published experiences through the
 * Flex API, and picking one fills the URL field with its manifest. Its failures are
 * silent (an empty tree, or no Browse button at all), so only an end-to-end pick shows
 * them. Needs the instance configured with E2E_CEROS_API_KEY; bootstrap-aem.sh does that.
 */
test.describe('Experience picker', { tag: [TAGS.cerosFlex, TAGS.picker] }, () => {
  test.skip(!cerosApiKey(), 'E2E_CEROS_API_KEY is not set, so the picker has no account')

  test('picks an experience from the account and stores its manifest', async ({
    page,
    editor,
    authoredPage,
    aemRequest,
  }) => {
    await PageEditorActions.for(page).openComponentDialog(editor, authoredPage.componentPath)
    const actions = CerosFlexDialogActions.for(editor.cerosFlexDialog)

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
