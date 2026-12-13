import { describe, expect, it } from 'vitest';
import { apiUrl, defaultApiBase } from '../src/lib/apiBase';

describe('apiUrl', () => {
  it('stays relative for the web app (no base set)', () => {
    expect(apiUrl('/api/scan', '')).toBe('/api/scan');
  });
  it('is absolute in the iPhone app, without a double slash', () => {
    expect(apiUrl('/api/scan', 'https://grocery-pantry-rho.vercel.app/')).toBe('https://grocery-pantry-rho.vercel.app/api/scan');
    expect(apiUrl('/api/push', 'https://grocery-pantry-rho.vercel.app')).toBe('https://grocery-pantry-rho.vercel.app/api/push');
  });
});

describe('defaultApiBase', () => {
  it('uses the live site in a build that sets it (the iPhone app)', () => {
    expect(defaultApiBase({ DEV: false, VITE_API_BASE: 'https://example.vercel.app' })).toBe('https://example.vercel.app');
  });
  it('stays on this site in local dev, whatever .env.local says', () => {
    expect(defaultApiBase({ DEV: true, VITE_API_BASE: 'https://example.vercel.app' })).toBe('');
  });
  it('stays on this site when nothing is set (the website)', () => {
    expect(defaultApiBase({ DEV: false })).toBe('');
  });
});
