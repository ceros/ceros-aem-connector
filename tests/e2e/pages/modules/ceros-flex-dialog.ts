import type { Locator, Page } from '@playwright/test'
import { DIALOG_FIELD, DIALOG_LABEL } from '@constants/ceros-flex-constants'
import { TIMEOUTS } from '@constants/timeouts'
import { CoralSelect } from '@pages/modules/coral-select'

/**
 * The Ceros Flex component dialog.
 *
 * A Granite Touch UI dialog, so it renders in the top-level author document rather than
 * in the canvas iframe. Sections are shown and hidden by the component's own
 * dialog-showhide handler, keyed off the delivery-mode select, so section visibility is
 * the observable proof that a select change actually fired its events.
 *
 * Readiness gates only; assertions belong to specs.
 */
export class CerosFlexDialog {
  readonly root: Locator
  readonly mode: CoralSelect
  readonly inlineType: CoralSelect
  readonly manifestUrlInput: Locator
  readonly browseButton: Locator
  readonly fetchButton: Locator
  readonly importFileInput: Locator
  readonly analyticsCheckbox: Locator
  readonly inlineHeightInput: Locator
  readonly inlineSection: Locator
  readonly inlineHeightSection: Locator
  readonly importSection: Locator
  readonly submitButton: Locator
  readonly cancelButton: Locator
  readonly errorToast: Locator
  readonly successToast: Locator

  constructor(readonly page: Page) {
    // Scoped to the dialog that carries the component's own mode field, so a second
    // dialog open elsewhere in the editor cannot satisfy these locators.
    // role, not the Coral element name, and disambiguated by the component's own mode
    // field so another dialog open in the editor cannot satisfy it.
    this.root = page
      .locator(`[role="dialog"]:has([name="${DIALOG_FIELD.mode}"])`)
      .describe('ceros flex dialog')

    this.mode = new CoralSelect(page, this.root, DIALOG_FIELD.mode)
    this.inlineType = new CoralSelect(page, this.root, DIALOG_FIELD.inlineType)

    this.manifestUrlInput = this.root
      .locator(`[name="${DIALOG_FIELD.manifestUrl}"]`)
      .describe('experience url input')
    // Injected only when the instance has a Flex API key configured.
    this.browseButton = this.root
      .getByRole('button', { name: DIALOG_LABEL.browse })
      .describe('browse experiences button')
    // Shown in Store mode only.
    this.fetchButton = this.root
      .getByRole('button', { name: DIALOG_LABEL.fetch, exact: true })
      .describe('fetch button')
    // Class from import-archive.js: the injected file input carries no label.
    this.importFileInput = this.root
      .locator('input[type="file"].cerosflex-import-file')
      .describe('import archive input')
    this.analyticsCheckbox = this.root
      .getByRole('checkbox', { name: DIALOG_LABEL.analytics })
      .describe('analytics checkbox')
    this.inlineHeightInput = this.root
      .locator(`[name="${DIALOG_FIELD.inlineHeight}"]`)
      .describe('inline height input')

    this.inlineSection = this.root
      .locator('.cerosflex-mode-toggle')
      .filter({ has: page.locator(`[name="${DIALOG_FIELD.inlineType}"]`) })
      .describe('inline section')
    this.inlineHeightSection = this.root
      .locator('.cerosflex-inline-type-toggle')
      .describe('inline height section')
    this.importSection = this.root.locator('.cerosflex-import-section').describe('import section')

    this.submitButton = this.root.locator('.cq-dialog-submit').describe('dialog done button')
    this.cancelButton = this.root.locator('.cq-dialog-cancel').describe('dialog cancel button')

    // Granite renders validation failures as a foundation-ui toast outside the dialog.
    this.errorToast = page.locator('coral-toast[variant="error"]').describe('error toast')
    this.successToast = page.locator('coral-toast[variant="success"]').describe('success toast')
  }

  async waitForOpen(): Promise<void> {
    await this.root.waitFor({ timeout: TIMEOUTS.LONG })
    await this.mode.trigger.waitFor({ timeout: TIMEOUTS.SHORT })
  }

  async waitForClosed(): Promise<void> {
    await this.root.waitFor({ state: 'hidden', timeout: TIMEOUTS.LONG })
  }

  /** jQuery runs a request's callbacks before it counts the request done. */
  async waitForScriptRequestsSettled(): Promise<void> {
    await this.page.waitForFunction(
      () => (window as unknown as { Granite: { $: { active: number } } }).Granite.$.active === 0,
    )
  }
}
