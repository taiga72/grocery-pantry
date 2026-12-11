import { describe, expect, it, vi } from 'vitest';
import { lookupBarcode, MODEL, readImages, ScanError, validateImages, type ClaudeLike } from '../api/scan';

const fake = (response: object) => {
  const parse = vi.fn().mockResolvedValue(response);
  return { client: { beta: { messages: { parse } } } as unknown as ClaudeLike, parse };
};

describe('readImages', () => {
  it('sends the photo, item list and schema to Claude with fallbacks on', async () => {
    const { client, parse } = fake({ stop_reason: 'end_turn', parsed_output: { store: 'S&R', lines: [] } });
    const out = await readImages(client, 'receipt', [{ media_type: 'image/jpeg', data: 'abc' }], ['Eggs', 'Bananas (lakatan)']);
    expect(out).toEqual({ store: 'S&R', lines: [] });
    const req = parse.mock.calls[0][0];
    expect(req.model).toBe(MODEL);
    expect(req.fallbacks).toBe('default');
    expect(req.betas).toEqual(['server-side-fallback-2026-07-01']);
    expect(req.output_config.format.type).toBe('json_schema');
    expect(req.messages[0].content[0]).toEqual({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'abc' } });
    expect(req.messages[0].content[1].text).toContain('- Bananas (lakatan)');
    expect(req).not.toHaveProperty('thinking');
  });
  it('turns refusals and empty output into friendly errors', async () => {
    await expect(readImages(fake({ stop_reason: 'refusal', parsed_output: null }).client, 'price_tag', [{ media_type: 'image/jpeg', data: 'x' }], [])).rejects.toBeInstanceOf(ScanError);
    await expect(readImages(fake({ stop_reason: 'end_turn', parsed_output: null }).client, 'price_tag', [{ media_type: 'image/jpeg', data: 'x' }], [])).rejects.toThrow("Couldn't read");
  });
});

describe('validateImages', () => {
  it('strips data URLs and rejects bad input', () => {
    expect(validateImages([{ media_type: 'image/jpeg', data: 'data:image/jpeg;base64,QQ==' }])).toEqual([{ media_type: 'image/jpeg', data: 'QQ==' }]);
    expect(() => validateImages([])).toThrow();
    expect(() => validateImages([{ media_type: 'image/gif', data: 'x' }])).toThrow();
    expect(() => validateImages(Array(5).fill({ media_type: 'image/jpeg', data: 'x' }))).toThrow();
  });
});

describe('lookupBarcode', () => {
  it('reads Open Food Facts', async () => {
    const f = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 1, product: { product_name: 'Yan Yan Strawberry', brands: 'Meiji, Meiji Seika', quantity: '50 g' } })));
    expect(await lookupBarcode('4902777011110', f)).toEqual({ found: true, name: 'Yan Yan Strawberry', brand: 'Meiji', quantity: '50 g' });
    expect(f.mock.calls[0][0]).toContain('/api/v2/product/4902777011110.json');
  });
  it('handles unknown codes and network errors', async () => {
    expect(await lookupBarcode('123456789', vi.fn().mockResolvedValue(new Response('{"status":0}')))).toEqual({ found: false });
    expect(await lookupBarcode('123456789', vi.fn().mockRejectedValue(new Error('down')))).toEqual({ found: false });
    await expect(lookupBarcode('abc')).rejects.toThrow();
  });
});
