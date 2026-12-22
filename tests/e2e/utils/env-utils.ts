import { AEM_DEFAULT_PASSWORD, AEM_DEFAULT_USER } from '@constants/aem-constants'

/** The AEM SDK quickstart's author port. Everything else derives from BASE_URL. */
export const DEFAULT_BASE_URL = 'http://localhost:4502'

/**
 * Normalise BASE_URL: trim, drop trailing slashes, add a scheme if missing.
 * The scheme defaults to http, not https: a local author serves plain HTTP and a
 * TLS failure on the first navigation reads like a component bug.
 */
export const BASE_URL = (() => {
  const candidate = (process.env.BASE_URL ?? DEFAULT_BASE_URL).trim()
  if (!candidate) return DEFAULT_BASE_URL
  const raw = candidate.replace(/\/+$/, '')
  return /^https?:\/\//.test(raw) ? raw : `http://${raw}`
})()

/** Read a variable that has no safe default, failing with what to set rather than later. */
const required = (name: string, purpose: string): string => {
  const value = process.env[name]?.trim()
  if (!value) throw new Error(`${name} is not set. It names ${purpose}; see .env.example.`)
  return value
}

/**
 * The site pages are created under, and the editable template they use. Any site works
 * whose template allows the Ceros Flex component in its layout container.
 */
export const siteRoot = () => required('E2E_AEM_SITE_ROOT', 'the site the suite authors into')
export const pageTemplate = () =>
  required('E2E_AEM_PAGE_TEMPLATE', 'the template new test pages are created from')

/** The author account. Global setup signs in once; the session authenticates browser and REST. */
export const aemUser = () => process.env.E2E_AEM_USER ?? AEM_DEFAULT_USER
export const aemPassword = () => process.env.E2E_AEM_PASSWORD ?? AEM_DEFAULT_PASSWORD

/**
 * The Ceros dev environment the suite targets. This is the only piece that varies by
 * deployment: the experiences and account are fixed test data derived from it, so
 * pointing the whole suite at another dev env is a one-value change. Defaults to the
 * shared `latest` env.
 *
 * Prod is a different TLD and API host, so it is intentionally not expressible through
 * these templates.
 */
export const cerosEnv = (): string => process.env.E2E_CEROS_ENV?.trim() || 'latest'

/**
 * A Flex experience on the `automation` test account. Flex serves from the vanity host
 * `<account>.<env>.cerosdev.site/<slug>`, and the connector derives `manifest.v1.json`
 * from it.
 *
 * The connector is Flex-only: a legacy Studio URL passes the dialog's URL check and then
 * fails the save, because the authoritative gate fetches a manifest that does not exist
 * for it.
 *
 * Not every published Flex experience serves its manifest. Pick one whose
 * `<url>/manifest.v1.json` answers 200 before changing this; the page answering 200 and
 * advertising `x-flex-manifest` is not enough.
 */
export const CEROS_FLEX_EXPERIENCE_NAME = 'Inclusion and Leadership'

/** In the fake API's account too, but not published, so the picker must leave it out. */
export const UNPUBLISHED_EXPERIENCE_NAME = 'Inclusion and Leadership draft'

export const cerosFlexExperienceUrl = (): string =>
  `https://automation.${cerosEnv()}.cerosdev.site/inclusion-and-leadership`

/**
 * What the component stores after a dialog save, which is not what the author typed. The
 * connector resolves the pasted page URL to its manifest and persists that, so asserting
 * on it proves the resolution happened rather than that the field was echoed back.
 */
export const cerosFlexManifestUrl = (): string => `${cerosFlexExperienceUrl()}/manifest.v1.json`

/** Not a secret: only the fake Flex API accepts it. bootstrap-aem.sh writes the same value. */
export const FLEX_API_KEY = 'e2e-not-a-secret'

export const flexApiPort = (): number => Number(process.env.E2E_FLEX_API_PORT?.trim() || 4599)
