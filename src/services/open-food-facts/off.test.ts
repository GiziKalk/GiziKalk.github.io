import { beforeEach, describe, expect, it } from 'vitest';
import { OffError, clearOffCache, fetchProduct, isValidGtin, mapOffProduct, normalizeBarcode, searchProducts } from './off';

const NOW = '2026-02-01T00:00:00.000Z';
// SYNTHETIC product shaped like the Open Food Facts API v2 response. Numbers are test inputs only.
const product = (over: Record<string, unknown> = {}) => ({
  code: '4006381333931', product_name: 'Produk Uji', brands: 'Merek Uji', quantity: '500 g', product_quantity_unit: 'g',
  serving_size: '30 g', serving_quantity: 30, last_modified_t: 1767225600,
  image_front_small_url: 'https://images.openfoodfacts.org/images/products/x/front.jpg',
  nutriments: {
    'energy-kcal_100g': 400, proteins_100g: 8, carbohydrates_100g: 70, sugars_100g: 20, fat_100g: 10, 'saturated-fat_100g': 4,
    fiber_100g: 3, sodium_100g: 0.4, calcium_100g: 0.12, 'vitamin-d_100g': 0.000005,
  },
  ...over,
});

describe('barcodes', () => {
  it('validates GTIN check digits', () => {
    expect(isValidGtin('4006381333931')).toBe(true);
    expect(isValidGtin('4006381333932')).toBe(false);
    expect(isValidGtin('12345')).toBe(false);
    expect(isValidGtin('96385074')).toBe(true);
  });
  it('strips spaces and hyphens', () => expect(normalizeBarcode(' 4006-3813 33931 ')).toBe('4006381333931'));
});

describe('mapOffProduct', () => {
  it('converts grams to GiziKalk units and labels the record as a package declaration', () => {
    const { food, warnings } = mapOffProduct(product(), NOW);
    expect(food).toBeDefined();
    expect(food!.quality).toBe('packaged');
    expect(food!.nutrients).toMatchObject({ energyKcal: 400, protein: 8, carbs: 70, fat: 10, fiber: 3 });
    expect(food!.nutrients.sodium).toBeCloseTo(400, 6);
    expect(food!.nutrients.calcium).toBeCloseTo(120, 6);
    expect(food!.nutrients.vitD).toBeCloseTo(5, 6);
    expect(food!.basis).toBe('per100g');
    expect(food!.servings?.[0]).toMatchObject({ unit: 'serving', grams: 30, origin: 'package' });
    expect(food!.sourceUpdated).toBe('2026-01-01T00:00:00.000Z');
    expect(food!.imageUrl).toContain('images.openfoodfacts.org');
    expect(warnings).toEqual([]);
  });
  it('drops image URLs from other hosts', () => {
    expect(mapOffProduct(product({ image_front_small_url: 'https://evil.example/x.jpg' }), NOW).food!.imageUrl).toBeUndefined();
  });
  it('detects liquids as per 100 mL', () => {
    const f = mapOffProduct(product({ quantity: '250 ml', product_quantity_unit: 'ml', serving_quantity: 250 }), NOW).food!;
    expect(f.basis).toBe('per100ml');
    expect(f.servings?.[0]).toMatchObject({ ml: 250 });
  });
  it('warns about missing macros instead of reading them as zero', () => {
    const { food, warnings } = mapOffProduct(product({ nutriments: { 'energy-kcal_100g': 100, proteins_100g: 2 } }), NOW);
    expect('carbs' in food!.nutrients).toBe(false);
    expect(warnings.join(' ')).toContain('karbohidrat');
    expect(warnings.join(' ')).toContain('tidak dianggap nol');
  });
  it('converts kJ and derives sodium from salt, and says so', () => {
    const f = mapOffProduct(product({ nutriments: { energy_100g: 836.8, proteins_100g: 1, salt_100g: 2.5 } }), NOW).food!;
    expect(f.nutrients.energyKcal).toBeCloseTo(200, 8);
    expect(f.nutrients.sodium).toBeCloseTo(1000, 8);
    expect(f.dataNotes?.join(' ')).toContain('garam');
  });
  it('rejects products without nutrition data or with impossible energy', () => {
    expect(mapOffProduct(product({ nutriments: {} }), NOW).fatal).toContain('belum memiliki data gizi');
    expect(mapOffProduct(product({ nutriments: {}, nutrition_data_per: 'serving' }), NOW).fatal).toContain('per sajian');
    expect(mapOffProduct(product({ nutriments: { 'energy-kcal_100g': 5000 } }), NOW).fatal).toContain('tidak valid');
    expect(mapOffProduct({ product_name: 'x' }, NOW).fatal).toContain('barcode');
  });
  it('warns when macros exceed 100 g per 100 g, serving or date is missing, or the name is empty', () => {
    const w = mapOffProduct(product({ nutriments: { 'energy-kcal_100g': 400, proteins_100g: 60, carbohydrates_100g: 50, fat_100g: 10 }, serving_quantity: undefined, last_modified_t: undefined, product_name: undefined }), NOW);
    const text = w.warnings.join(' ');
    expect(text).toContain('melebihi 100 g');
    expect(text).toContain('sajian');
    expect(text).toContain('pembaruan');
    expect(w.food!.nameId).toBe('Produk 4006381333931');
  });
});

type FakeRes = { ok: boolean; status: number; json: () => Promise<unknown> };
const reply = (status: number, body: unknown): FakeRes => ({ ok: status >= 200 && status < 300, status, json: async () => body });

describe('fetchProduct / searchProducts', () => {
  beforeEach(() => clearOffCache());
  it('returns a found product', async () => {
    const r = await fetchProduct('4006381333931', { fetchImpl: async () => reply(200, { status: 1, product: product() }) });
    expect(r.status).toBe('found');
  });
  it('not found for status 0 and for HTTP 404', async () => {
    expect((await fetchProduct('4006381333931', { fetchImpl: async () => reply(200, { status: 0 }) })).status).toBe('not-found');
    clearOffCache();
    expect((await fetchProduct('4006381333931', { fetchImpl: async () => reply(404, {}) })).status).toBe('not-found');
  });
  it('flags products without usable nutrition data', async () => {
    const r = await fetchProduct('4006381333931', { fetchImpl: async () => reply(200, { status: 1, product: product({ nutriments: {} }) }) });
    expect(r.status).toBe('unusable');
  });
  it('warns about a wrong check digit but still looks the product up', async () => {
    const r = await fetchProduct('4006381333932', { fetchImpl: async () => reply(200, { status: 0 }) });
    expect(r.gtinWarning).toContain('pemeriksa');
  });
  it('rejects malformed barcodes without any request', async () => {
    let called = false;
    await expect(fetchProduct('12ab', { fetchImpl: async () => { called = true; return reply(200, {}); } })).rejects.toMatchObject({ kind: 'invalid' });
    expect(called).toBe(false);
  });
  it('maps rate limiting, server errors, network failure and timeouts to clear errors', async () => {
    await expect(fetchProduct('4006381333931', { fetchImpl: async () => reply(429, {}) })).rejects.toMatchObject({ kind: 'rate-limit' });
    clearOffCache();
    await expect(fetchProduct('4006381333931', { fetchImpl: async () => reply(503, {}) })).rejects.toMatchObject({ kind: 'http' });
    clearOffCache();
    await expect(fetchProduct('4006381333931', { fetchImpl: async () => { throw new TypeError('Failed to fetch'); } })).rejects.toMatchObject({ kind: 'network' });
    clearOffCache();
    const never = (_u: string, init?: { signal?: AbortSignal }) => new Promise<FakeRes>((_res, rej) => init?.signal?.addEventListener('abort', () => rej(new DOMException('x', 'AbortError'))));
    await expect(fetchProduct('4006381333931', { fetchImpl: never, timeoutMs: 20 })).rejects.toMatchObject({ kind: 'timeout' });
  });
  it('propagates a caller abort and caches identical requests', async () => {
    const ctrl = new AbortController();
    const slow = (_u: string, init?: { signal?: AbortSignal }) => new Promise<FakeRes>((_res, rej) => init?.signal?.addEventListener('abort', () => rej(new DOMException('x', 'AbortError'))));
    const p = fetchProduct('4006381333931', { fetchImpl: slow, signal: ctrl.signal });
    ctrl.abort();
    await expect(p).rejects.not.toBeInstanceOf(OffError);
    clearOffCache();
    let calls = 0;
    const ok = async () => { calls += 1; return reply(200, { status: 1, product: product() }); };
    await fetchProduct('4006381333931', { fetchImpl: ok });
    await fetchProduct('4006381333931', { fetchImpl: ok });
    expect(calls).toBe(1);
  });
  it('search maps every hit and keeps unusable ones with a reason', async () => {
    const fetchImpl = async () => reply(200, { count: 2, products: [product(), product({ code: '111111111', nutriments: {} })] });
    const r = await searchProducts('uji', { fetchImpl });
    expect(r.total).toBe(2);
    expect(r.hits[0]!.food).toBeDefined();
    expect(r.hits[1]!.fatal).toBeDefined();
    await expect(searchProducts('a')).rejects.toMatchObject({ kind: 'invalid' });
  });
});
