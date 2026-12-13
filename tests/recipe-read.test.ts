import { describe, expect, it, vi } from 'vitest';
import { fetchRecipePage, pageText, readRecipeGemini, recipeUrl, ScanError, structuredRecipe, type GeminiLike } from '../api/scan';

const ld = (data: object) => `<html><head><title>Adobo | Site</title><script type="application/ld+json">${JSON.stringify(data)}</script></head><body><nav>Menu</nav><p>Story</p></body></html>`;

describe('structuredRecipe', () => {
  it('reads a schema.org Recipe inside @graph, with step sections', () => {
    const html = ld({ '@context': 'https://schema.org', '@graph': [{ '@type': 'WebPage' }, {
      '@type': ['Recipe'], name: 'Chicken Adobo', recipeYield: ['4', '4 servings'], totalTime: 'PT45M',
      recipeIngredient: ['2 lbs chicken', '1/2 cup soy sauce &amp; vinegar'],
      recipeInstructions: [{ '@type': 'HowToSection', name: 'Marinate', itemListElement: [{ '@type': 'HowToStep', text: 'Marinate for 30 minutes.' }] }, { '@type': 'HowToStep', text: '<b>Simmer</b> 20 minutes.' }],
    }] });
    const t = structuredRecipe(html)!;
    expect(t).toContain('Recipe: Chicken Adobo');
    expect(t).toContain('Yield: 4');
    expect(t).toContain('- 1/2 cup soy sauce & vinegar');
    expect(t).toContain('1. Marinate:');
    expect(t).toContain('2. Marinate for 30 minutes.');
    expect(t).toContain('3. Simmer 20 minutes.');
  });
  it('returns null when the page has no recipe data', () => {
    expect(structuredRecipe(ld({ '@type': 'Article', name: 'x' }))).toBeNull();
    expect(structuredRecipe('<script type="application/ld+json">{broken</script>')).toBeNull();
  });
});

describe('pageText', () => {
  it('keeps the title, description and body, drops scripts and menus', () => {
    const t = pageText('<title>Sinigang</title><meta property="og:description" content="Sour tamarind soup"><script>var x=1</script><nav>Home</nav><ul><li>1 kg pork</li><li>Kangkong</li></ul>');
    expect(t).toContain('Sinigang');
    expect(t).toContain('Sour tamarind soup');
    expect(t).toContain('- 1 kg pork');
    expect(t).not.toContain('var x');
    expect(t).not.toContain('Home');
  });
});

describe('recipeUrl', () => {
  it('accepts public web links and turns social links into a screenshot tip', () => {
    expect(recipeUrl(' https://www.panlasangpinoy.com/adobo/ ').hostname).toBe('www.panlasangpinoy.com');
    expect(() => recipeUrl('https://www.instagram.com/reel/abc/')).toThrow(/Screenshot the caption/);
    expect(() => recipeUrl('https://vt.tiktok.com/x')).toThrow(/Screenshot/);
    expect(() => recipeUrl('not a link')).toThrow(ScanError);
    expect(() => recipeUrl('http://localhost:3000')).toThrow(ScanError);
    expect(() => recipeUrl('http://169.254.169.254/latest')).toThrow(ScanError);
    expect(() => recipeUrl('file:///etc/passwd')).toThrow(ScanError);
  });
});

describe('fetchRecipePage', () => {
  const page = (body: string, init: ResponseInit = {}, url = 'https://example.com/r') => {
    const res = new Response(body, { headers: { 'content-type': 'text/html' }, ...init });
    Object.defineProperty(res, 'url', { value: url });
    return vi.fn().mockResolvedValue(res) as unknown as typeof fetch;
  };
  it('prefers structured data', async () => {
    const t = await fetchRecipePage(new URL('https://example.com/r'), page(ld({ '@type': 'Recipe', name: 'Tinola', recipeIngredient: ['1 chicken'], recipeInstructions: 'Boil.' })));
    expect(t).toMatch(/^Web page: example.com/);
    expect(t).toContain('Recipe: Tinola');
  });
  it('explains blocked pages and redirects into Instagram', async () => {
    await expect(fetchRecipePage(new URL('https://example.com/r'), page('no', { status: 403 }))).rejects.toThrow(/error 403/);
    await expect(fetchRecipePage(new URL('https://bit.ly/x'), page('<p>hi</p>', {}, 'https://www.instagram.com/p/x'))).rejects.toThrow(/Screenshot/);
  });
});

describe('readRecipeGemini', () => {
  it('sends photos with the recipe prompt and checks the answer', async () => {
    const recipe = { found: true, title: 'Ginataang kalabasa', servings: 4, minutes: 30, ingredients: [{ name: 'Squash', amount: '500 g' }], steps: ['Simmer 10 minutes.'] };
    const generateContent = vi.fn().mockResolvedValue({ text: JSON.stringify(recipe) });
    const out = await readRecipeGemini({ models: { generateContent } } as unknown as GeminiLike, '', [{ media_type: 'image/jpeg', data: 'a' }, { media_type: 'image/png', data: 'b' }]);
    expect(out.title).toBe('Ginataang kalabasa');
    const req = generateContent.mock.calls[0][0];
    expect(req.contents[0].parts).toHaveLength(3);
    expect(req.contents[0].parts[2].text).toContain('these 2 photos');
    expect(req.config.systemInstruction).toContain('Copy the recipe faithfully');
    const bad = vi.fn().mockResolvedValue({ text: '{"nope":1}' });
    await expect(readRecipeGemini({ models: { generateContent: bad } } as unknown as GeminiLike, 'x')).rejects.toThrow("Couldn't read the recipe");
  });
});

describe('swaps', () => {
  it('lists the dish, the missing ingredients and the pantry', async () => {
    const { swapsText, swapsGemini } = await import('../api/scan');
    const t = swapsText('Sinigang', ['Fish sauce'], ['Patis', 'Light soy sauce']);
    expect(t).toContain('Dish: Sinigang');
    expect(t).toContain('Missing:\n- Fish sauce');
    expect(t).toContain('- Light soy sauce');
    const generateContent = vi.fn().mockResolvedValue({ text: JSON.stringify({ swaps: [{ missing: 'Fish sauce', use: ['Patis'], how: 'Same amount.' }] }) });
    const out = await swapsGemini({ models: { generateContent } } as unknown as GeminiLike, t);
    expect(out.swaps[0].use).toEqual(['Patis']);
    expect(generateContent.mock.calls[0][0].config.systemInstruction).toContain('ONLY from their pantry list');
  });
});
