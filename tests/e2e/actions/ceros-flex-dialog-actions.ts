import { test as base } from '@playwright/test'
import { DELIVERY_MODE, SIZING } from '@constants/aem-constants'
import { VALIDATE_MANIFEST_URL_PATH } from '@constants/ceros-flex-constants'
import { TIMEOUTS } from '@constants/timeouts'
import type { CerosFlexDialog } from '@pages/modules/ceros-flex-dialog'
import type { ExperiencePicker } from '@pages/modules/experience-picker'

/**
 * AEM posts a dialog to the component path with `jcr:content` escaped as `_jcr_content`,
 * so a raw path match never fires.
 */
const saveMatcher = (componentPath: string) => {
  const escaped = componentPath.replace('jcr:content', '_jcr_content')
  return (url: string) => url.includes(componentPath) || url.includes(escaped)
}

/** Multi-step workflows over the Ceros Flex dialog. */
export class CerosFlexDialogActions {
  static for(dialog: CerosFlexDialog): CerosFlexDialogActions {
    return new CerosFlexDialogActions(dialog)
  }

  constructor(readonly dialog: CerosFlexDialog) {}

  /**
   * Configure inline delivery at a fixed height: two dependent selects, each revealing
   * the next field. Waiting on the revealed section rather than on the select is what
   * makes this detect a select change that did not propagate.
   *
   * The experience URL is optional because it is the only part that reaches Ceros; left
   * out, the same dialog work is exercised with nothing external in the way.
   */
  async configureScrollingInline(height: string, url?: string): Promise<void> {
    await base.step('Set delivery mode -> inline', async () => {
      await this.dialog.mode.choose(DELIVERY_MODE.inline)
      await this.dialog.inlineSection.waitFor({ timeout: TIMEOUTS.SHORT })
    })

    await base.step('Set inline type -> scrolling', async () => {
      await this.dialog.inlineType.choose(SIZING.scrolling)
      await this.dialog.inlineHeightSection.waitFor({ timeout: TIMEOUTS.SHORT })
    })

    await base.step('Fill the height and, when given, the experience URL', async () => {
      await this.dialog.inlineHeightInput.fill(height)
      if (url) await this.dialog.manifestUrlInput.fill(url)
    })
  }

  /**
   * Store mode: paste the URL and click Fetch, which starts a background job that copies
   * the experience into the DAM. The Fetch button appearing is the proof the mode change
   * propagated; the job's outcome is a toast, left to the spec.
   */
  async fetchStoredCopy(url: string): Promise<void> {
    await base.step('Set delivery mode -> store', async () => {
      await this.dialog.mode.choose(DELIVERY_MODE.store)
      await this.dialog.fetchButton.waitFor({ timeout: TIMEOUTS.SHORT })
    })

    await base.step('Fill the experience URL and click Fetch', async () => {
      await this.dialog.manifestUrlInput.fill(url)
      await this.dialog.fetchButton.click()
    })
  }

  /**
   * HTML Import mode: choosing the file starts the upload and a background job that
   * unpacks it into the DAM. There is no Import button.
   */
  async importArchive(archivePath: string): Promise<void> {
    await base.step('Set delivery mode -> import', async () => {
      await this.dialog.mode.choose(DELIVERY_MODE.import)
      await this.dialog.importFileInput.waitFor({ timeout: TIMEOUTS.SHORT })
    })

    await base.step('Choose the export archive', async () => {
      await this.dialog.importFileInput.setInputFiles(archivePath)
    })
  }

  /** Pick an experience through the Browse picker, which fills the URL field and closes. */
  async pickExperience(picker: ExperiencePicker, name: string): Promise<void> {
    await base.step(`Pick "${name}" from the experience picker`, async () => {
      await this.dialog.browseButton.click()
      await picker.waitForOpen()
      await picker.searchInput.fill(name)
      await picker.experience(name).click()
      await picker.root.waitFor({ state: 'detached', timeout: TIMEOUTS.SHORT })
    })
  }

  /**
   * Click Done and wait for the component to be written.
   *
   * The wait is on the component POST, not on the dialog closing. Coral leaves the dialog
   * mounted and `is-open` after a successful save, only marking it `aria-hidden`, so
   * Playwright still sees it and a wait for hidden times out against a save that worked.
   */
  async submitAndWaitForSave(componentPath: string): Promise<number> {
    return base.step('Submit the dialog', async () => {
      const matches = saveMatcher(componentPath)
      const save = this.dialog.page.waitForResponse(
        (response) => matches(response.url()) && response.request().method() === 'POST',
        { timeout: TIMEOUTS.LONG },
      )
      await this.dialog.submitButton.click()
      return (await save).status()
    })
  }

  /**
   * The same, for a dialog carrying an experience URL. validate-on-submit.js intercepts
   * the click in the capture phase, blocks it, posts the URL for server-side validation,
   * and only then re-dispatches a synthetic click, so both responses have to be awaited.
   */
  async submitValidatedAndWaitForSave(
    componentPath: string,
  ): Promise<{ validation: number; save: number }> {
    return base.step('Submit the dialog with an experience URL', async () => {
      const matches = saveMatcher(componentPath)
      const validation = this.dialog.page.waitForResponse(
        (response) => response.url().includes(VALIDATE_MANIFEST_URL_PATH),
        { timeout: TIMEOUTS.LONG },
      )
      const save = this.dialog.page.waitForResponse(
        (response) => matches(response.url()) && response.request().method() === 'POST',
        { timeout: TIMEOUTS.LONG },
      )
      await this.dialog.submitButton.click()
      return { validation: (await validation).status(), save: (await save).status() }
    })
  }
}
