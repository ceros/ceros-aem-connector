import type { FrameLocator, Locator, Page } from '@playwright/test'
import { TIMEOUTS } from '@constants/timeouts'

/**
 * The AEM page editor's canvas.
 *
 * Authored content renders inside `#ContentFrame`, which is same-origin with the author,
 * while the edit toolbar and every dialog live in the top document. Callers that need
 * component markup go through `frame`; callers that need editor chrome use the page.
 *
 * Readiness gates only; assertions belong to specs.
 */
export class EditorCanvas {
  readonly contentFrame: Locator
  readonly frame: FrameLocator
  readonly toolbar: Locator
  readonly configureAction: Locator
  readonly insertAction: Locator
  readonly onboardingOverlay: Locator

  constructor(readonly page: Page) {
    this.contentFrame = page.locator('#ContentFrame').describe('editor content frame')
    this.frame = page.frameLocator('#ContentFrame')
    this.toolbar = page.locator('#EditableToolbar').describe('component edit toolbar')
    this.configureAction = this.toolbar
      .locator('[data-action="CONFIGURE"]')
      .describe('configure action')
    this.insertAction = this.toolbar.locator('[data-action="INSERT"]').describe('insert action')
    this.onboardingOverlay = page
      .locator('coral-overlay.granite-shell-onboarding[open]')
      .describe('editor onboarding overlay')
  }

  /** The editable overlay for a component, which is what a click actually targets. */
  overlay(componentPath: string): Locator {
    return this.page
      .locator(`.cq-Overlay[data-path="${componentPath}"]`)
      .describe(`overlay: ${componentPath}`)
  }

  /** The "Drag components here" drop zone at the end of a container. */
  containerPlaceholder(containerPath: string): Locator {
    return this.overlay(`${containerPath}/*`)
  }

  async waitForReady(): Promise<void> {
    await this.contentFrame.waitFor({ timeout: TIMEOUTS.LONG })
    // Editable overlays are drawn after the canvas loads; without one, a click lands on
    // the page rather than selecting a component.
    await this.page.locator('.cq-Overlay').first().waitFor({ timeout: TIMEOUTS.LONG })
    await this.dismissOnboarding()
  }

  /**
   * Close the onboarding overlay if it rendered. Global setup turns it off by preference,
   * but that preference name carries an AEM version suffix, so this covers an SDK whose
   * overlay the preference does not match. It swallows pointer events, which makes the
   * next click time out against a component that is plainly visible underneath.
   */
  async dismissOnboarding(): Promise<void> {
    if (!(await this.onboardingOverlay.isVisible())) return
    await this.page.keyboard.press('Escape')
    await this.onboardingOverlay.waitFor({ state: 'hidden', timeout: TIMEOUTS.SHORT })
  }

  async selectComponent(componentPath: string): Promise<void> {
    const overlay = this.overlay(componentPath)
    await overlay.waitFor({ timeout: TIMEOUTS.LONG })
    await overlay.click()
    await this.toolbar.waitFor({ timeout: TIMEOUTS.SHORT })
  }
}
