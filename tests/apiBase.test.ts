import { describe, expect, it } from 'vitest';
import { apiUrl } from '../src/lib/apiBase';

describe('apiUrl', () => {
  it('stays relative for the web app (no base set)', () => {
    expect(apiUrl('/api/scan', '')).toBe('/api/scan');
  });
  it('is absolute in the iPhone app, without a double slash', () => {
    expect(apiUrl('/api/scan', 'https://grocery-pantry-rho.vercel.app/')).toBe('https://grocery-pantry-rho.vercel.app/api/scan');
    expect(apiUrl('/api/push', 'https://grocery-pantry-rho.vercel.app')).toBe('https://grocery-pantry-rho.vercel.app/api/push');
  });
});
