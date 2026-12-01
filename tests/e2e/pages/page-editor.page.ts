import type { Page } from '@playwright/test'
import { CerosFlexDialog } from '@pages/modules/ceros-flex-dialog'
import { EditorCanvas } from '@pages/modules/editor-canvas'
import { ExperiencePicker } from '@pages/modules/experience-picker'
import { InsertComponentDialog } from '@pages/modules/insert-component-dialog'

/** The AEM page editor, with the pieces this suite drives hanging off it. */
export class PageEditorPage {
  readonly canvas: EditorCanvas
  readonly cerosFlexDialog: CerosFlexDialog
  readonly insertDialog: InsertComponentDialog
  readonly experiencePicker: ExperiencePicker

  constructor(readonly page: Page) {
    this.canvas = new EditorCanvas(page)
    this.cerosFlexDialog = new CerosFlexDialog(page)
    this.insertDialog = new InsertComponentDialog(page)
    this.experiencePicker = new ExperiencePicker(page)
  }

  static editorUrl(pagePath: string): string {
    return `/editor.html${pagePath}.html`
  }
}
