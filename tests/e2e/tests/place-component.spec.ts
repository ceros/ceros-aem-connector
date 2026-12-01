import { expect, test } from '@fixtures/fixtures'
import { PageEditorActions } from '@actions/page-editor-actions'
import {
  CEROS_FLEX_COMPONENT_PATH,
  CEROS_FLEX_RESOURCE_TYPE,
  CEROS_FLEX_TITLE,
  CONTENT_CONTAINER,
} from '@constants/aem-constants'
import { COMPONENT_CLASS } from '@constants/ceros-flex-constants'
import { createPage, deletePage, readNode, uniqueSuffix } from '@utils/aem-rest-client'
import { TAGS } from '@utils/test-tags'

/**
 * Every other spec starts from a component created over REST. This is the one that proves
 * an author can add it at all: the template allows it, and the Insert dialog lists it
 * under its title.
 */
test.describe('Place the component', { tag: [TAGS.cerosFlex] }, () => {
  test('an author inserts Ceros Flex into an empty container', async ({ page, aemRequest }) => {
    const suffix = uniqueSuffix()

    const pagePath = await test.step('Create an empty page', () =>
      createPage(aemRequest, `e2e ${suffix}`, `e2e-${suffix}`))

    const containerPath = `${pagePath}/${CONTENT_CONTAINER}`

    try {
      const actions = PageEditorActions.for(page)
      const editor = await actions.openEditor(pagePath)
      await actions.insertComponent(
        editor,
        containerPath,
        CEROS_FLEX_COMPONENT_PATH,
        CEROS_FLEX_TITLE,
      )

      await expect(editor.canvas.frame.locator(COMPONENT_CLASS.placeholder)).toBeVisible()

      // The node name is AEM's choice, so find the child by what it renders as.
      const container = await readNode(aemRequest, `${containerPath}.1`)
      const types = Object.values(container)
        .filter((child): child is Record<string, unknown> => typeof child === 'object')
        .map((child) => child['sling:resourceType'])
      expect(types).toContain(CEROS_FLEX_RESOURCE_TYPE)
    } finally {
      await deletePage(aemRequest, pagePath)
    }
  })
})
