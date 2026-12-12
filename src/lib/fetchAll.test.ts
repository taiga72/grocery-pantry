import { describe, expect, it } from 'vitest';
import { fetchAll, PAGE } from './fetchAll';

describe('fetchAll', () => {
  it('keeps asking until a page comes back short', async () => {
    const rows = Array.from({ length: 2345 }, (_, i) => i);
    const asked: [number, number][] = [];
    const out = await fetchAll((a, b) => { asked.push([a, b]); return Promise.resolve({ data: rows.slice(a, b + 1), error: null }); });
    expect(out).toHaveLength(2345);
    expect(asked).toEqual([[0, PAGE - 1], [PAGE, 2 * PAGE - 1], [2 * PAGE, 3 * PAGE - 1]]);
  });
  it('throws the error', async () => {
    await expect(fetchAll(() => Promise.resolve({ data: null, error: { message: 'boom' } }))).rejects.toThrow('boom');
  });
});
