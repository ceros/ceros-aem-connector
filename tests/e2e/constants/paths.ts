import path from 'node:path'

/** Where global setup persists the authenticated session. */
export const AUTH_STORAGE_STATE = path.join(__dirname, '..', '.auth', 'author.json')
