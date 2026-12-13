import { afterEach, describe, expect, it, vi } from 'vitest';
import { APP_ORIGIN, corsHeaders, OPTIONS, POST } from '../api/scan';

const APP = 'capacitor://localhost';

describe('CORS for the iPhone app', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('allows only the app origin', () => {
    expect(APP_ORIGIN).toBe(APP);
    const h = corsHeaders(APP);
    expect(h['Access-Control-Allow-Origin']).toBe(APP);
    expect(h['Access-Control-Allow-Headers']).toMatch(/Authorization/);
    expect(h['Access-Control-Allow-Headers']).toMatch(/Content-Type/);
    expect(h['Access-Control-Allow-Methods']).toBe('POST, OPTIONS');
    expect(h.Vary).toBe('Origin');
  });
  it('adds nothing for other sites or same-origin requests', () => {
    expect(corsHeaders('https://evil.example')).toEqual({});
    expect(corsHeaders(null)).toEqual({});
  });
  it('answers the preflight from the app', async () => {
    const res = await OPTIONS(new Request('https://x/api/scan', { method: 'OPTIONS', headers: { Origin: APP } }));
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(APP);
  });
  it('keeps the CORS header on errors, so the app shows the real message', async () => {
    vi.stubEnv('SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('SUPABASE_ANON_KEY', 'anon');
    const res = await POST(new Request('https://x/api/scan', { method: 'POST', headers: { Origin: APP }, body: '{}' }));
    expect(res.status).toBe(401);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(APP);
    expect(await res.json()).toEqual({ error: 'Please sign in again.' });
  });
  it('adds no CORS header to web requests', async () => {
    vi.stubEnv('SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('SUPABASE_ANON_KEY', 'anon');
    const res = await POST(new Request('https://x/api/scan', { method: 'POST', body: '{}' }));
    expect(res.status).toBe(401);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
});
