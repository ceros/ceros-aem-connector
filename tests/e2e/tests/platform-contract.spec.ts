import { expect, test } from '@fixtures/fixtures'
import { PageEditorActions } from '@actions/page-editor-actions'
import { LOGIN_PATH, PLATFORM_HOOKS, hookMessage } from '@constants/aem-constants'
import { TAGS } from '@utils/test-tags'

/**
 * A tripwire, not a feature test. It asserts only that the AEM platform hooks this suite
 * hangs off still exist, so an SDK upgrade that moves one fails here, once, naming the
 * hook and the file that depends on it, instead of surfacing as a timeout inside every
 * spec that configures a component.
 *
 * Deliberately shallow. It proves a hook is present, not that it still behaves, so a
 * configure action that stopped opening dialogs would pass. The component specs are the
 * check for behaviour.
 */
test.describe('AEM platform contract', { tag: [TAGS.platformContract] }, () => {
  test('the page editor still exposes the hooks this suite drives', async ({
    page,
    editor,
    authoredPage,
  }) => {
    const { contentFrame, editableOverlay, editableToolbar, configureAction } = PLATFORM_HOOKS

    await expect(page.locator(contentFrame.selector), hookMessage(contentFrame)).toBeAttached()

    await expect(
      page.locator(editableOverlay.selector).first(),
      hookMessage(editableOverlay),
    ).toBeAttached()

    // Selecting a component is what draws the toolbar, so the two are asserted together.
    await editor.canvas.selectComponent(authoredPage.componentPath)

    await expect(page.locator(editableToolbar.selector), hookMessage(editableToolbar)).toBeVisible()

    await expect(
      page.locator(editableToolbar.selector).locator(configureAction.selector),
      hookMessage(configureAction),
    ).toBeAttached()
  })

  test('a container still offers Insert and its dialog', async ({ page, editor, authoredPage }) => {
    const { insertAction, insertDialog } = PLATFORM_HOOKS
    const container = authoredPage.componentPath.replace(/\/[^/]+$/, '')
    await editor.canvas.containerPlaceholder(container).click()

    await expect(
      page.locator(PLATFORM_HOOKS.editableToolbar.selector).locator(insertAction.selector),
      hookMessage(insertAction),
    ).toBeVisible()

    await editor.canvas.insertAction.click()
    await expect(page.locator(insertDialog.selector), hookMessage(insertDialog)).toBeVisible()
  })

  test('a component dialog still exposes its submit control', async ({
    page,
    editor,
    authoredPage,
  }) => {
    const { dialogSubmit } = PLATFORM_HOOKS
    await PageEditorActions.for(page).openComponentDialog(editor, authoredPage.componentPath)

    await expect(
      editor.cerosFlexDialog.root.locator(dialogSubmit.selector),
      hookMessage(dialogSubmit),
    ).toBeVisible()
  })

  test('the login form still exposes the fields global setup types into', async ({ page }) => {
    const { loginUser, loginPassword, loginSubmit } = PLATFORM_HOOKS
    // Signed out, because global setup runs against an anonymous author.
    await page.context().clearCookies()
    await page.goto(LOGIN_PATH)

    for (const hook of [loginUser, loginPassword, loginSubmit]) {
      await expect(page.locator(hook.selector), hookMessage(hook)).toBeAttached()
    }
  })
})
