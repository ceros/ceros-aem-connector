import path from 'node:path'

/** Where global setup persists the authenticated session. */
export const AUTH_STORAGE_STATE = path.join(__dirname, '..', '.auth', 'author.json')

/** A real Ceros HTML export (.tar.gz) of the suite's test experience, for HTML Import. */
export const CEROS_EXPORT_ARCHIVE = path.join(__dirname, '..', 'data', 'ceros-export.tar.gz')
