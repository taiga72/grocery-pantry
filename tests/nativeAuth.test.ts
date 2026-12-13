import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { APP_REDIRECT, readCallback, signInWithProvider } from '../src/lib/nativeAuth';

const fakeAuth = () => {
  const signInWithOAuth = vi.fn().mockResolvedValue({ data: { url: 'https://example.supabase.co/auth/v1/authorize?x=1' }, error: null });
  const exchangeCodeForSession = vi.fn().mockResolvedValue({ error: null });
  const setSession = vi.fn().mockResolvedValue({ error: null });
  return { auth: { signInWithOAuth, exchangeCodeForSession, setSession } as unknown as SupabaseClient['auth'], signInWithOAuth, exchangeCodeForSession, setSession };
};

describe('readCallback', () => {
  it('reads a code', () => {
    expect(readCallback(`${APP_REDIRECT}?code=abc`)).toEqual({ code: 'abc' });
  });
  it('reads tokens from the hash', () => {
    expect(readCallback(`${APP_REDIRECT}#access_token=a&refresh_token=r`)).toEqual({ accessToken: 'a', refreshToken: 'r' });
  });
  it("throws the provider's error", () => {
    expect(() => readCallback(`${APP_REDIRECT}#error=access_denied&error_description=Denied`)).toThrow('Denied');
  });
  it('throws when nothing came back', () => {
    expect(() => readCallback(APP_REDIRECT)).toThrow('Sign-in didn’t finish. Try again.');
  });
});

describe('signInWithProvider', () => {
  it('uses the app redirect and asks which Google account', async () => {
    const { auth, signInWithOAuth } = fakeAuth();
    await signInWithProvider(auth, 'google', { start: vi.fn().mockResolvedValue({ url: `${APP_REDIRECT}?code=abc` }) });
    expect(APP_REDIRECT).toBe('com.kimsantiago.kusina://auth');
    expect(signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: APP_REDIRECT, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
    });
  });
  it('opens the sheet with the app scheme and stores the session', async () => {
    const { auth, exchangeCodeForSession } = fakeAuth();
    const start = vi.fn().mockResolvedValue({ url: `${APP_REDIRECT}?code=abc` });
    await expect(signInWithProvider(auth, 'google', { start })).resolves.toBe(true);
    expect(start).toHaveBeenCalledWith({ url: 'https://example.supabase.co/auth/v1/authorize?x=1', callbackScheme: 'com.kimsantiago.kusina' });
    expect(exchangeCodeForSession).toHaveBeenCalledWith('abc');
  });
  it('closing the sheet is not an error', async () => {
    const { auth, exchangeCodeForSession } = fakeAuth();
    const start = vi.fn().mockRejectedValue(Object.assign(new Error('Sign-in was cancelled.'), { code: 'cancelled' }));
    await expect(signInWithProvider(auth, 'google', { start })).resolves.toBe(false);
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
  });
  it('other failures are errors', async () => {
    const { auth } = fakeAuth();
    const start = vi.fn().mockRejectedValue(new Error('Couldn’t open the sign-in page.'));
    await expect(signInWithProvider(auth, 'google', { start })).rejects.toThrow('Couldn’t open the sign-in page.');
  });
});
