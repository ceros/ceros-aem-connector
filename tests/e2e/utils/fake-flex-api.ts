import http from 'node:http'
import {
  CEROS_FLEX_EXPERIENCE_NAME,
  FLEX_API_KEY,
  UNPUBLISHED_EXPERIENCE_NAME,
  flexApiPort,
} from '@utils/env-utils'

const ACCOUNT_ID = 'e2e-account'

const ROUTES: Record<string, unknown> = {
  '/accounts/current-account': { accountResourceId: ACCOUNT_ID, accountName: 'E2E account' },
  [`/accounts/${ACCOUNT_ID}/folder-tree?expand=experiences&depth=0`]: {
    resources: [
      {
        resourceId: 'e2e-folder',
        name: 'E2E folder',
        accountSlug: 'automation',
        children: [],
        experiences: {
          resources: [
            {
              resourceId: 'e2e-published',
              name: CEROS_FLEX_EXPERIENCE_NAME,
              status: 'published',
              primaryAliasSlug: 'inclusion-and-leadership',
            },
            {
              resourceId: 'e2e-unpublished',
              name: UNPUBLISHED_EXPERIENCE_NAME,
              status: 'unpublished',
              primaryAliasSlug: 'e2e-unpublished',
            },
          ],
        },
      },
    ],
  },
}

/**
 * The part of the Ceros API that the experience picker reads. The connector calls it from
 * the AEM server, so a browser route cannot stand in. It answers only the exact requests
 * that the connector must send: path, query, key and version header.
 */
export async function startFakeFlexApi(): Promise<() => Promise<void>> {
  const server = http.createServer((request, response) => {
    const send = (status: number, body: unknown) => {
      response.writeHead(status, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify(body))
    }
    if (request.headers.authorization !== `Bearer ${FLEX_API_KEY}`) {
      return send(401, { message: 'wrong key' })
    }
    if (!request.headers['x-ceros-api-version']) return send(400, { message: 'no version' })
    const body = ROUTES[request.url ?? '']
    return body ? send(200, body) : send(404, { message: `no route for ${request.url}` })
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(flexApiPort(), '127.0.0.1', resolve)
  })
  return () => new Promise((resolve) => server.close(() => resolve()))
}
