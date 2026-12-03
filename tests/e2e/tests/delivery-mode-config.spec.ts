import { expect, test } from '@fixtures/fixtures'
import { CerosFlexDialogActions } from '@actions/ceros-flex-dialog-actions'
import { PageEditorActions } from '@actions/page-editor-actions'
import { DELIVERY_MODE, SIZING } from '@constants/aem-constants'
import { cerosFlexExperienceUrl, cerosFlexManifestUrl } from '@utils/env-utils'
import { configureComponent, readNode } from '@utils/aem-rest-client'
import { TAGS } from '@utils/test-tags'

const INLINE_HEIGHT = '640px'

/**
 * The chained delivery-mode configuration: the component's hardest authoring surface.
 * Two dependent Coral selects, each revealing the next field through the component's own
 * show/hide handler, finishing on a Done button whose click is intercepted, and on the
 * URL case validated server-side, before being re-dispatched.
 *
 * Section visibility is asserted between the selects on purpose. It is the only
 * observable that separates "the select changed" from "the select's events propagated",
 * which is the failure the component reimplemented AEM's handler to avoid.
 *
 * Split by what each case needs, so the half that answers the drivability question keeps
 * running when the Ceros side is unavailable.
 */
test.describe('Delivery mode configuration', { tag: [TAGS.cerosFlex, TAGS.dialog] }, () => {
  test('configures scrolling inline delivery and stores it on the component', async ({
    page,
    editor,
    authoredPage,
    aemRequest,
  }) => {
    await PageEditorActions.for(page).openComponentDialog(editor, authoredPage.componentPath)

    const dialog = editor.cerosFlexDialog
    const actions = CerosFlexDialogActions.for(dialog)

    // Inline sizing is unreachable until the mode select propagates.
    await expect(dialog.inlineSection).toBeHidden()

    await actions.configureScrollingInline(INLINE_HEIGHT)

    await expect(dialog.inlineSection).toBeVisible()
    await expect(dialog.inlineHeightSection).toBeVisible()

    expect(await actions.submitAndWaitForSave(authoredPage.componentPath)).toBeLessThan(400)

    // The deterministic oracle: what the dialog persisted, not what it displayed.
    const stored = await readNode(aemRequest, authoredPage.componentPath)
    expect(stored).toMatchObject({
      cerosMode: DELIVERY_MODE.inline,
      cerosInlineType: SIZING.scrolling,
      cerosInlineHeight: INLINE_HEIGHT,
    })
  })

  test('resolves an experience URL and stores it alongside the delivery mode', async ({
    page,
    editor,
    authoredPage,
    aemRequest,
  }) => {
    await PageEditorActions.for(page).openComponentDialog(editor, authoredPage.componentPath)

    const actions = CerosFlexDialogActions.for(editor.cerosFlexDialog)
    await actions.configureScrollingInline(INLINE_HEIGHT, cerosFlexExperienceUrl())

    // Both gates: the dialog's own URL check, then the save-time PostProcessor that
    // fetches the manifest and aborts the write when it cannot.
    const { validation, save } = await actions.submitValidatedAndWaitForSave(
      authoredPage.componentPath,
    )
    expect(validation).toBe(200)
    expect(save).toBeLessThan(400)

    // The stored value is the resolved manifest, not the pasted page URL, so this asserts
    // the connector actually resolved the vanity host rather than echoing the field back.
    const stored = await readNode(aemRequest, authoredPage.componentPath)
    expect(stored).toMatchObject({
      cerosMode: DELIVERY_MODE.inline,
      manifestUrl: cerosFlexManifestUrl(),
    })
  })

  // A component saved before the analytics switch has no stored choice. Its dialog has
  // to open the way it renders: only the iframe embed reported, so saving an old Always
  // Fetch component must not turn reporting on. The default comes from a custom field
  // that reads the component off the dialog request, which only a running AEM wires up.
  test('opens analytics the way an older component renders', async ({
    page,
    editor,
    authoredPage,
    aemRequest,
  }) => {
    const dialog = editor.cerosFlexDialog
    const editorActions = PageEditorActions.for(page)

    await test.step('An older Always Fetch component opens with analytics off', async () => {
      await configureComponent(aemRequest, authoredPage.componentPath, {
        cerosMode: DELIVERY_MODE.fetch,
      })
      await editorActions.openComponentDialog(editor, authoredPage.componentPath)

      await expect(dialog.analyticsCheckbox).toBeVisible()
      await expect(dialog.analyticsCheckbox).not.toBeChecked()
    })

    await test.step('An older iframe embed opens with analytics on', async () => {
      await dialog.cancelButton.click()
      await dialog.waitForClosed()
      await configureComponent(aemRequest, authoredPage.componentPath, {
        cerosMode: DELIVERY_MODE.embed,
      })
      await editorActions.openComponentDialog(editor, authoredPage.componentPath)

      await expect(dialog.analyticsCheckbox).toBeVisible()
      await expect(dialog.analyticsCheckbox).toBeChecked()
    })
  })
})
