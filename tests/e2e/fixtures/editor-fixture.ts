import { PageEditorActions } from '@actions/page-editor-actions'
import { aemPageFixture } from '@fixtures/aem-page-fixture'
import type { PageEditorPage } from '@pages/page-editor.page'

export interface EditorFixture {
  /** The page editor, open on the fixture page with its canvas ready. */
  editor: PageEditorPage
}

export const editorFixture = aemPageFixture.extend<EditorFixture>({
  editor: async ({ page, authoredPage }, use, testInfo) => {
    try {
      const editor = await PageEditorActions.for(page).openEditor(authoredPage.path)
      await use(editor)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      throw new Error(`[${testInfo.title}] failed to open the editor: ${message}`)
    }
  },
})
