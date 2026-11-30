/**
 * Tags for filtering runs: `npx playwright test --grep @cerosFlex`.
 * Every test.describe carries at least one.
 */
export const TAGS = {
  cerosFlex: '@cerosFlex',
  dialog: '@dialog',
  platformContract: '@platformContract',
  picker: '@picker',
  render: '@render',
} as const
