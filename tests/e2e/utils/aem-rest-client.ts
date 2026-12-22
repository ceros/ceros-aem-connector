import type { APIRequestContext, APIResponse } from '@playwright/test'
import { CEROS_FLEX_RESOURCE_TYPE, CONTENT_CONTAINER } from '@constants/aem-constants'
import { pageTemplate, siteRoot } from '@utils/env-utils'

/** AEM answers failures in HTML, so surface the status plus a readable slice of the body. */
async function errorDetail(response: APIResponse): Promise<string> {
  const body = (await response.text())
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return `HTTP ${response.status()} ${body.slice(0, 300)}`
}

export type CreatedPage = {
  path: string
  componentPath: string
}

export const uniqueSuffix = (): string =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

/** Create an empty page from the configured template and return its path. */
export async function createPage(
  request: APIRequestContext,
  title: string,
  label: string,
): Promise<string> {
  const parentPath = siteRoot()
  const created = await request.post('/bin/wcmcommand', {
    form: { cmd: 'createPage', parentPath, title, label, template: pageTemplate() },
  })
  if (!created.ok()) {
    throw new Error(`createPage failed for ${label}: ${await errorDetail(created)}`)
  }
  return `${parentPath}/${label}`
}

/**
 * Create a page and drop an unconfigured Ceros Flex component into its container.
 *
 * Two calls because AEM splits them: /bin/wcmcommand owns page creation, and the Sling
 * POST servlet owns node creation. The component node is deliberately created with only
 * a resource type, so the page renders the placeholder and needs no network.
 */
export async function createPageWithComponent(
  request: APIRequestContext,
  title: string,
  label: string,
): Promise<CreatedPage> {
  const path = await createPage(request, title, label)
  return { path, componentPath: await addComponent(request, path, 'cerosflex') }
}

/** Add an unconfigured Ceros Flex component to a page's container and return its path. */
export async function addComponent(
  request: APIRequestContext,
  pagePath: string,
  name: string,
): Promise<string> {
  const componentPath = `${pagePath}/${CONTENT_CONTAINER}/${name}`

  const node = await request.post(componentPath, {
    form: {
      'jcr:primaryType': 'nt:unstructured',
      'sling:resourceType': CEROS_FLEX_RESOURCE_TYPE,
    },
  })
  if (!node.ok()) {
    throw new Error(`component insert failed at ${componentPath}: ${await errorDetail(node)}`)
  }

  return componentPath
}

/** Write component properties directly, for specs whose subject is render, not the dialog. */
export async function configureComponent(
  request: APIRequestContext,
  componentPath: string,
  properties: Record<string, string>,
): Promise<void> {
  const response = await request.post(componentPath, { form: properties })
  if (!response.ok()) {
    throw new Error(`configure failed at ${componentPath}: ${await errorDetail(response)}`)
  }
}

/** Read a component node's stored properties back. The deterministic oracle for a dialog save. */
export async function readNode(
  request: APIRequestContext,
  nodePath: string,
): Promise<Record<string, unknown>> {
  const response = await request.get(`${nodePath}.json`)
  if (!response.ok()) {
    throw new Error(`read failed at ${nodePath}: HTTP ${response.status()}`)
  }
  return (await response.json()) as Record<string, unknown>
}

export async function deletePage(request: APIRequestContext, path: string): Promise<void> {
  await request.post(path, { form: { ':operation': 'delete' } })
}
