/// <reference types="vite/client" />
/**
 * Where the API lives. The web app calls it on its own site (relative URL); the iPhone app runs from
 * capacitor://localhost, so its build sets VITE_API_BASE to the live site.
 */
export function apiUrl(path: string, base: string = import.meta.env.VITE_API_BASE ?? ''): string {
  return base.replace(/\/+$/, '') + path;
}
