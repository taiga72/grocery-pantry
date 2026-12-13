/// <reference types="vite/client" />
/**
 * Where the API lives. The web app calls it on its own site (relative URL); the iPhone app runs from
 * capacitor://localhost, so its build sets VITE_API_BASE to the live site.
 */
/**
 * The API's base for this build: VITE_API_BASE in a build (the iPhone app's), but never on the dev server, where
 * .env.local's VITE_API_BASE would send requests to the live site, which only lets the iPhone app call it.
 */
export function defaultApiBase(env: { DEV?: boolean; VITE_API_BASE?: string }): string {
  return env.DEV ? '' : env.VITE_API_BASE ?? '';
}

export function apiUrl(path: string, base: string = defaultApiBase(import.meta.env)): string {
  return base.replace(/\/+$/, '') + path;
}
