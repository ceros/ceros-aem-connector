import type { Locator, Page } from '@playwright/test'
import { PLATFORM_HOOKS } from '@constants/aem-constants'
import { TIMEOUTS } from '@constants/timeouts'

/**
 * AEM's Insert New Component dialog, opened from a container's Insert action.
 *
 * A top-document Coral dialog, like the component dialogs. Items are keyed by the
 * component's /apps path, which is this repo's contract, so only the dialog root is
 * a platform hook.
 *
 * Readiness gates only; assertions belong to specs.
 */
export class InsertComponentDialog {
  readonly root: Locator
  readonly searchInput: Locator

  constructor(readonly page: Page) {
    this.root = page
      .locator(PLATFORM_HOOKS.insertDialog.selector)
      .describe('insert component dialog')
    this.searchInput = this.root.getByRole('searchbox').describe('insert dialog search')
  }

  item(componentPath: string): Locator {
    return this.root
      .locator(`coral-list-item[value="${componentPath}"]`)
      .describe(`insert item ${componentPath}`)
  }

  async waitForOpen(): Promise<void> {
    await this.root.waitFor({ timeout: TIMEOUTS.MEDIUM })
    await this.searchInput.waitFor({ timeout: TIMEOUTS.SHORT })
  }
}
