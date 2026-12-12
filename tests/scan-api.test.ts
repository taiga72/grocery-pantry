import { describe, expect, it, vi } from 'vitest';
import { GEMINI_MODEL, geminiSchema, lookupBarcode, mealIdeasGemini, mealIdeasText, MODEL, recipeStepsGemini, recipeStepsText, PriceTagSchema, readImages, readImagesGemini, ReceiptSchema, ScanError, validateImages, type ClaudeLike, type GeminiLike } from '../api/scan';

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

describe('readImagesGemini', () => {
  const gem = (response: object) => {
    const generateContent = vi.fn().mockResolvedValue(response);
    return { ai: { models: { generateContent } } as unknown as GeminiLike, generateContent };
  };
  const receipt = { store: 'S&R', branch: null, purchased_on: '2026-12-11', total: 100, notes: null, lines: [
    { raw_text: 'EGGS', name: 'Eggs', kind: 'item', qty: 1, unit_price: 100, weight_kg: null, line_total: 100, matched_item: 'Eggs', tag: null },
  ] };
  it('sends photos inline with a JSON schema and validates the answer', async () => {
    const { ai, generateContent } = gem({ text: JSON.stringify(receipt), candidates: [{ finishReason: 'STOP' }] });
    expect(await readImagesGemini(ai, 'receipt', [{ media_type: 'image/jpeg', data: 'abc' }], ['Eggs'])).toEqual(receipt);
    const req = generateContent.mock.calls[0][0];
    expect(req.model).toBe(GEMINI_MODEL);
    expect(req.contents[0].parts[0]).toEqual({ inlineData: { mimeType: 'image/jpeg', data: 'abc' } });
    expect(req.contents[0].parts[1].text).toContain('- Eggs');
    expect(req.config.responseMimeType).toBe('application/json');
    expect(req.config.responseJsonSchema).not.toHaveProperty('$schema');
    expect(req.config.systemInstruction).toContain('Cebu');
  });
  it('reads several products from one photo', async () => {
    const products = { products: [
      { name: 'Fresh milk', matched_item: 'Milk', count: 2, size: '1 L', storage: 'fridge', best_before: null, barcode: null },
      { name: 'Dishwashing liquid', matched_item: null, count: 1, size: null, storage: 'household', best_before: null, barcode: null },
    ] };
    const { ai, generateContent } = gem({ text: JSON.stringify(products), candidates: [{ finishReason: 'STOP' }] });
    expect(await readImagesGemini(ai, 'products', [{ media_type: 'image/jpeg', data: 'abc' }], ['Milk'])).toEqual(products);
    expect(generateContent.mock.calls[0][0].contents[0].parts[1].text).toContain('every different grocery');
  });
  it('rejects answers that do not fit the schema', async () => {
    await expect(readImagesGemini(gem({ text: '{"store":1}' }).ai, 'receipt', [{ media_type: 'image/jpeg', data: 'x' }], [])).rejects.toBeInstanceOf(ScanError);
    await expect(readImagesGemini(gem({ text: 'not json' }).ai, 'price_tag', [{ media_type: 'image/jpeg', data: 'x' }], [])).rejects.toBeInstanceOf(ScanError);
    await expect(readImagesGemini(gem({ text: '', candidates: [{ finishReason: 'MAX_TOKENS' }] }).ai, 'receipt', [{ media_type: 'image/jpeg', data: 'x' }], [])).rejects.toThrow('too long');
  });
  it('builds a schema Gemini understands (types, nullable, enums)', () => {
    const s = geminiSchema(ReceiptSchema) as { properties: Record<string, { type?: unknown }> };
    expect(s.properties.store.type).toEqual(['string', 'null']);
    expect(JSON.stringify(geminiSchema(PriceTagSchema))).toContain('"enum":["pc","kg","pack"]');
  });
});

describe('meal ideas', () => {
  it('describes the pantry with amounts, expiry, recent meals and the wish', () => {
    const text = mealIdeasText([{ name: 'Chicken', qty: '1.1 kg', expires: '2026-12-13' }, { name: 'Gata' }], ['Adobo'], 'quick', '2026-12-11');
    expect(text).toContain('Today is 2026-12-11.');
    expect(text).toContain('- Chicken (1.1 kg), best before 2026-12-13');
    expect(text).toContain('- Gata');
    expect(text).toContain("Cooked recently (don't repeat): Adobo");
    expect(text).toContain("They'd like: quick");
  });
  it('reads ideas from Gemini and rejects bad JSON', async () => {
    const ideas = { ideas: [{ title: 'Chicken curry', why: 'Uses gata.', minutes: 40, ingredients: [{ name: 'Chicken', from_pantry: true }], steps: ['Cook.'] }] };
    const generateContent = vi.fn().mockResolvedValue({ text: JSON.stringify(ideas) });
    const ai = { models: { generateContent } } as unknown as GeminiLike;
    expect(await mealIdeasGemini(ai, 'pantry')).toEqual(ideas);
    expect(generateContent.mock.calls[0][0].config.responseJsonSchema.properties.ideas.type).toBe('array');
    const bad = { models: { generateContent: vi.fn().mockResolvedValue({ text: 'nope' }) } } as unknown as GeminiLike;
    await expect(mealIdeasGemini(bad, 'x')).rejects.toBeInstanceOf(ScanError);
  });
});

describe('recipe steps', () => {
  it('describes the dish and asks for timed steps', () => {
    const text = recipeStepsText('Chicken tinola', ['Chicken', 'Sayote', ' '], 2);
    expect(text).toContain('Dish: Chicken tinola');
    expect(text).toContain('Servings: 2');
    expect(text).toContain('- Sayote');
    expect(text).not.toContain('-  ');
  });
  it('reads steps from Gemini and rejects empty ones', async () => {
    const steps = { minutes: 45, steps: ['Saute ginger.', 'Simmer for 20 minutes.'] };
    const ai = { models: { generateContent: vi.fn().mockResolvedValue({ text: JSON.stringify(steps) }) } } as unknown as GeminiLike;
    expect(await recipeStepsGemini(ai, 'x')).toEqual(steps);
    const empty = { models: { generateContent: vi.fn().mockResolvedValue({ text: JSON.stringify({ minutes: null, steps: [] }) }) } } as unknown as GeminiLike;
    await expect(recipeStepsGemini(empty, 'x')).rejects.toBeInstanceOf(ScanError);
  });
});
