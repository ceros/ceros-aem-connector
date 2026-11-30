import type { Locator, Page } from '@playwright/test'
import { TIMEOUTS } from '@constants/timeouts'

/**
 * The Ceros experience picker the Browse button opens.
 *
 * The component's own overlay, appended to the page body rather than inside the
 * dialog, so it is located from the page. Its classes are declared in this repo.
 *
 * Readiness gates only; assertions belong to specs.
 */
export class ExperiencePicker {
  readonly root: Locator
  readonly searchInput: Locator

  constructor(readonly page: Page) {
    this.root = page.locator('.cerosflex-browse-overlay').describe('experience picker')
    this.searchInput = this.root.locator('.cerosflex-browse-search').describe('picker filter')
  }

  /** An experience row, matched exactly on its displayed name so a copy cannot also match. */
  experience(name: string): Locator {
    return this.root
      .locator('.cerosflex-browse-exp')
      .filter({
        has: this.page.locator('.cerosflex-browse-exp-name').getByText(name, { exact: true }),
      })
      .describe(`picker experience: ${name}`)
  }

  async waitForOpen(): Promise<void> {
    await this.root.waitFor({ timeout: TIMEOUTS.MEDIUM })
    await this.searchInput.waitFor({ timeout: TIMEOUTS.SHORT })
  }
}
