import type { Locator, Page } from '@playwright/test'
import { TIMEOUTS } from '@constants/timeouts'

/**
 * A Coral 3 select, driven the way an author drives it.
 *
 * Playwright's selectOption() does not work here. Granite renders
 * `granite/ui/components/coral/foundation/form/select` as a `<coral-select>` custom
 * element whose control is a button plus a popover list. Setting a value directly also
 * skips the events the component's own show/hide handler listens for, so dependent
 * fields would stay hidden and the test would pass against a dialog no author could
 * have reached.
 *
 * Two details the DOM forces:
 *  - The open list is portalled into a popover outside the select, so items cannot be
 *    scoped to it. They are scoped by the id in the trigger's `aria-controls` instead,
 *    which is exact; a page-wide option match also hits the hidden lists every other
 *    closed select on the page keeps mounted.
 *  - Items are matched on their `value`, not their label. The values are the contract
 *    the component stores and the specs assert on, and the rendered label carries
 *    formatting whitespace.
 *
 * Readiness gates only; assertions belong to specs.
 */
export class CoralSelect {
  readonly root: Locator
  readonly trigger: Locator

  constructor(
    private readonly page: Page,
    scope: Locator,
    readonly fieldName: string,
  ) {
    this.root = scope.locator(`coral-select[name="${fieldName}"]`).describe(`select ${fieldName}`)
    // ARIA, not Coral's internal `handle` attribute: the trigger advertises itself as a
    // listbox opener, and that survives a Coral template change.
    this.trigger = this.root
      .locator('button[aria-haspopup="listbox"]')
      .describe(`select ${fieldName} trigger`)
  }

  /** The option row for a stored value, scoped to this select's own popover list. */
  async item(value: string): Promise<Locator> {
    const listId = await this.trigger.getAttribute('aria-controls')
    if (!listId) {
      throw new Error(`select ${this.fieldName} has no aria-controls; its list is not open`)
    }
    return this.page
      .locator(`#${listId} [role="option"][value="${value}"]`)
      .describe(`option ${this.fieldName}=${value}`)
  }

  async open(): Promise<void> {
    await this.trigger.click()
    await this.trigger.waitFor({ state: 'visible', timeout: TIMEOUTS.SHORT })
  }

  /** Open the list and pick an option by its stored value, leaving the list closed. */
  async choose(value: string): Promise<void> {
    await this.open()
    const option = await this.item(value)
    await option.click()
    await option.waitFor({ state: 'hidden', timeout: TIMEOUTS.SHORT })
  }

  /** The value the select currently holds, read off the element rather than its label. */
  async value(): Promise<string> {
    return this.root.evaluate((el) => (el as HTMLElement & { value?: string }).value ?? '')
  }
}
