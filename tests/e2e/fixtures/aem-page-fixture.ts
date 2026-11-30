import { aemRequestUtilsFixture } from '@fixtures/aem-request-utils-fixture'
import {
  createPageWithComponent,
  deletePage,
  readNode,
  uniqueSuffix,
  type CreatedPage,
} from '@utils/aem-rest-client'

export interface AemPageFixture {
  /** A page carrying one unconfigured Ceros Flex component, removed in teardown. */
  authoredPage: CreatedPage
}

export const aemPageFixture = aemRequestUtilsFixture.extend<AemPageFixture>({
  authoredPage: async ({ aemRequest }, use, testInfo) => {
    const suffix = uniqueSuffix()
    const created = await createPageWithComponent(aemRequest, `e2e ${suffix}`, `e2e-${suffix}`)

    // The component node is what every spec drives, so prove it exists before the test
    // runs. Without this a missing node surfaces later as an unfindable overlay, which
    // reads like a canvas problem rather than a setup one.
    const node = await readNode(aemRequest, created.componentPath)
    if (!node['sling:resourceType']) {
      throw new Error(
        `[${testInfo.title}] component node has no resource type at ${created.componentPath}`,
      )
    }

    try {
      await use(created)
    } finally {
      await deletePage(aemRequest, created.path)
    }
  },
})
