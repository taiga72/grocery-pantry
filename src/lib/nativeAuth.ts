import { Capacitor, registerPlugin } from '@capacitor/core';
import type { Provider, SupabaseClient } from '@supabase/supabase-js';

/**
 * Sign-in inside the iPhone app. Google refuses to sign in inside an app's own web view, so the app opens
 * Apple's sign-in sheet (ios/App/App/WebAuthPlugin.swift) and Supabase sends it back to APP_REDIRECT.
 * That address must be listed in Supabase → Authentication → URL Configuration → Redirect URLs.
 */
export const APP_REDIRECT = 'com.kimsantiago.kusina://auth';

export interface WebAuthPlugin {
  start(options: { url: string; callbackScheme: string }): Promise<{ url: string }>;
}
const WebAuth = registerPlugin<WebAuthPlugin>('WebAuth');

/** True inside the iPhone app, false on the web. */
export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}

/** Reads what Supabase put on the address it sent the app back to. Throws its message when sign-in failed. */
export function readCallback(url: string): { code: string } | { accessToken: string; refreshToken: string } {
  const hash = url.indexOf('#');
  const query = url.indexOf('?');
  const params = new URLSearchParams([
    ...new URLSearchParams(query >= 0 ? url.slice(query + 1, hash > query ? hash : undefined) : ''),
    ...new URLSearchParams(hash >= 0 ? url.slice(hash + 1) : ''),
  ]);
  const failed = params.get('error_description') ?? params.get('error');
  if (failed) throw new Error(failed);
  const code = params.get('code');
  if (code) return { code };
  const accessToken = params.get('access_token');
  const refreshToken = params.get('refresh_token');
  if (accessToken && refreshToken) return { accessToken, refreshToken };
  throw new Error('Sign-in didn’t finish. Try again.');
}

/** Signs in with a provider through Apple's sign-in sheet. Resolves false when the person closed the sheet. */
export async function signInWithProvider(
  auth: SupabaseClient['auth'],
  provider: Provider,
  webAuth: WebAuthPlugin = WebAuth,
): Promise<boolean> {
  const { data, error } = await auth.signInWithOAuth({
    provider,
    options: { redirectTo: APP_REDIRECT, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
  });
  if (error) throw error;
  if (!data.url) throw new Error('Sign-in didn’t start. Try again.');
  let back: string;
  try {
    back = (await webAuth.start({ url: data.url, callbackScheme: APP_REDIRECT.split(':')[0] })).url;
  } catch (e) {
    if ((e as { code?: string }).code === 'cancelled') return false;
    throw e;
  }
  const result = readCallback(back);
  const { error: stored } = 'code' in result
    ? await auth.exchangeCodeForSession(result.code)
    : await auth.setSession({ access_token: result.accessToken, refresh_token: result.refreshToken });
  if (stored) throw stored;
  return true;
}
