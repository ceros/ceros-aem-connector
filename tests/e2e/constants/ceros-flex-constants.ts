/** Component markup and dialog vocabulary the specs assert on. */

export const DIALOG_FIELD = {
  mode: './cerosMode',
  manifestUrl: './manifestUrl',
  inlineType: './cerosInlineType',
  inlineHeight: './cerosInlineHeight',
  embedType: './cerosEmbedType',
  embedHeight: './cerosEmbedHeight',
  analytics: './cerosAnalytics',
} as const

export const DIALOG_LABEL = {
  mode: 'Delivery Mode',
  manifestUrl: 'Ceros Experience URL',
  inlineType: 'Inline Type',
  inlineHeight: 'Inline Height',
  browse: 'Browse Ceros Experiences',
  fetch: 'Fetch',
  analytics: 'Ceros analytics tracking',
} as const

/** Toast text the dialog shows when a background job or the picker finishes. */
export const NOTICE = {
  stored: 'Ceros experience fetched and stored.',
  imported: 'Ceros experience imported and stored.',
  experiencesFailed: 'Could not load experiences',
} as const

/**
 * The picker's two endpoints: whether it is on, and the account's experience tree.
 * Patterns, because Granite's jQuery appends a cache-busting query string.
 */
export const PICKER_ENDPOINT = {
  config: /\/bin\/ceros\/flex-api\/config\.json/,
  folderTree: /\/bin\/ceros\/flex-api\/folder-tree\.json/,
} as const

/** Where Store and HTML Import keep their copy of an experience. */
export const STORED_COPY_ROOT = '/content/dam/ceros/'

/** Rendered component markers. The placeholder needs no network, so it is the hermetic one. */
export const COMPONENT_CLASS = {
  placeholder: '.cmp-cerosflex__placeholder',
  inlinePreview: '.cmp-cerosflex__inline-preview',
  embedPreview: '.cmp-cerosflex__embed-preview',
  authorPreview: '.cmp-cerosflex__author-preview',
} as const

/**
 * Published-view hosts per delivery mode. Each ends up holding the experience's
 * <ceros-experience-viewer>: in light DOM (fetch), an open shadow root (inline) or the
 * iframe the embed script injects (embed).
 */
export const PUBLISHED_HOST = {
  fetch: '.cmp-cerosflex__content[data-flex-manifest-url]',
  inline: '[data-flex-inline][data-flex-manifest-url]',
  embed: '[data-ceros-experience] iframe',
} as const

export const EXPERIENCE_VIEWER = 'ceros-experience-viewer'

/** Server-side URL validation the Done button waits on (validate-on-submit.js). */
export const VALIDATE_MANIFEST_URL_PATH = '/bin/ceros/validate-manifest-url'
