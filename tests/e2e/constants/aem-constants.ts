/** AEM author defaults. The SDK quickstart ships these; they are public, not secrets. */
export const AEM_DEFAULT_USER = 'admin'
export const AEM_DEFAULT_PASSWORD = 'admin'

/**
 * Where a component lands inside a page: the layout container of an AEM Project
 * Archetype content template. The site and template themselves come from the
 * environment (E2E_AEM_SITE_ROOT, E2E_AEM_PAGE_TEMPLATE).
 */
export const CONTENT_CONTAINER = 'jcr:content/root/container/container'

/** The component under test, as stored on the node and as listed by the Insert dialog. */
export const CEROS_FLEX_RESOURCE_TYPE = 'connectors/ceros/components/cerosflex'
export const CEROS_FLEX_COMPONENT_PATH = `/apps/${CEROS_FLEX_RESOURCE_TYPE}`
export const CEROS_FLEX_TITLE = 'Ceros Flex'

/** Delivery modes the dialog offers, as stored in ./cerosMode. */
export const DELIVERY_MODE = {
  fetch: 'fetch',
  store: 'store',
  import: 'import',
  inline: 'inline',
  embed: 'embed',
} as const

/** Inline and iframe sizing, as stored in ./cerosInlineType and ./cerosEmbedType. */
export const SIZING = {
  fullHeight: 'fullheight',
  scrolling: 'scrolling',
} as const

/**
 * The AEM platform hooks this suite depends on, each with the file that would break.
 *
 * None of these is a documented contract. They are long-lived Touch UI internals, and
 * Adobe's own sample Cypress commands lean on the login ids and nothing else, so an SDK
 * upgrade can move any of them. platform-contract.spec.ts asserts they still exist, so
 * that upgrade fails once by name instead of as a timeout inside every other spec.
 */
export const PLATFORM_HOOKS = {
  contentFrame: { selector: '#ContentFrame', owner: 'pages/modules/editor-canvas.ts' },
  editableOverlay: { selector: '.cq-Overlay[data-path]', owner: 'pages/modules/editor-canvas.ts' },
  editableToolbar: { selector: '#EditableToolbar', owner: 'pages/modules/editor-canvas.ts' },
  configureAction: {
    selector: '[data-action="CONFIGURE"]',
    owner: 'pages/modules/editor-canvas.ts',
  },
  insertAction: { selector: '[data-action="INSERT"]', owner: 'pages/modules/editor-canvas.ts' },
  insertDialog: {
    selector: 'coral-dialog.InsertComponentDialog',
    owner: 'pages/modules/insert-component-dialog.ts',
  },
  dialogSubmit: { selector: '.cq-dialog-submit', owner: 'pages/modules/ceros-flex-dialog.ts' },
  loginUser: { selector: '#username', owner: 'global-setup.ts' },
  loginPassword: { selector: '#password', owner: 'global-setup.ts' },
  loginSubmit: { selector: '#submit-button', owner: 'global-setup.ts' },
} as const

export type PlatformHook = (typeof PLATFORM_HOOKS)[keyof typeof PLATFORM_HOOKS]

/** The failure message a moved hook should produce: what broke, and who depends on it. */
export const hookMessage = (hook: PlatformHook): string =>
  `AEM platform hook "${hook.selector}" is gone. ` +
  `The SDK moved it; ${hook.owner} depends on it and every spec using that file will now ` +
  `fail as a timeout. Fix it there, not in the specs.`

export const LOGIN_PATH = '/libs/granite/core/content/login.html'
