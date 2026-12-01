import { test as base } from '@playwright/test'
import type { Page } from '@playwright/test'
import { TIMEOUTS } from '@constants/timeouts'
import { PageEditorPage } from '@pages/page-editor.page'

/** Multi-step workflows over the AEM page editor. */
export class PageEditorActions {
  static for(page: Page): PageEditorActions {
    return new PageEditorActions(page)
  }

  constructor(readonly page: Page) {}

  /** Open the editor on a page and wait until its overlays are clickable. */
  async openEditor(pagePath: string): Promise<PageEditorPage> {
    const editor = new PageEditorPage(this.page)

    await base.step(`Open the page editor -> ${pagePath}`, async () => {
      await this.page.goto(PageEditorPage.editorUrl(pagePath))
      await editor.canvas.waitForReady()
    })

    return editor
  }

  /** Insert a component into a container the way an author does: drop zone, Insert, pick. */
  async insertComponent(
    editor: PageEditorPage,
    containerPath: string,
    componentPath: string,
    title: string,
  ): Promise<void> {
    await base.step(`Insert ${title} into the container`, async () => {
      const placeholder = editor.canvas.containerPlaceholder(containerPath)
      await placeholder.click()
      await editor.canvas.insertAction.click()
      await editor.insertDialog.waitForOpen()
      await editor.insertDialog.searchInput.fill(title)
      await editor.insertDialog.item(componentPath).click()
      await editor.insertDialog.root.waitFor({ state: 'hidden', timeout: TIMEOUTS.MEDIUM })
    })
  }

  /** Select a component and open its dialog through the edit toolbar. */
  async openComponentDialog(editor: PageEditorPage, componentPath: string): Promise<void> {
    await base.step('Open the component dialog', async () => {
      await editor.canvas.selectComponent(componentPath)
      await editor.canvas.configureAction.click()
      await editor.cerosFlexDialog.waitForOpen()
    })
  }
}
