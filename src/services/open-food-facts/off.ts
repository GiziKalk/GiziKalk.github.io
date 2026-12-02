/**
 * Open Food Facts client + mapper. OFF is community-contributed data, so every record is labelled
 * "Deklarasi produk kemasan", carries its last-update time, and shows explicit warnings when fields are
 * missing. A missing field is NEVER read as zero.
 */
import type { FoodRecord, NutrientKey, Serving } from '../../types/nutrition';
import { kjToKcal } from '../nutrition/nutrients';

export const OFF_ORIGIN = 'https://world.openfoodfacts.org';
const FIELDS = [
  'code', 'product_name', 'product_name_id', 'generic_name', 'brands', 'quantity', 'product_quantity', 'product_quantity_unit',
  'serving_size', 'serving_quantity', 'serving_quantity_unit', 'nutriments', 'nutrition_data_per',
  'ingredients_text', 'ingredients_text_id', 'allergens_tags', 'nutriscore_grade', 'nova_group',
  'image_front_small_url', 'image_front_url', 'last_modified_t',
].join(',');

export class OffError extends Error {
  constructor(public kind: 'timeout' | 'rate-limit' | 'network' | 'http' | 'invalid', message: string) {
    super(message);
    this.name = 'OffError';
  }
}

export const normalizeBarcode = (input: string): string => input.replace(/[\s-]+/g, '');

/** GTIN-8/12/13/14 check digit. */
export function isValidGtin(code: string): boolean {
  if (!/^\d+$/.test(code) || ![8, 12, 13, 14].includes(code.length)) return false;
  const digits = code.split('').map(Number);
  const check = digits.pop() as number;
  const sum = digits.reverse().reduce((s, d, i) => s + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

const num = (v: unknown): number | undefined => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return undefined;
};
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/** OFF stores every `<nutrient>_100g` value in grams, so each is multiplied into GiziKalk's standard unit. */
const GRAM_FIELDS: readonly [NutrientKey, string, number][] = [
  ['protein', 'proteins_100g', 1], ['carbs', 'carbohydrates_100g', 1], ['sugar', 'sugars_100g', 1], ['fiber', 'fiber_100g', 1],
  ['fat', 'fat_100g', 1], ['satFat', 'saturated-fat_100g', 1], ['transFat', 'trans-fat_100g', 1],
  ['cholesterol', 'cholesterol_100g', 1000], ['sodium', 'sodium_100g', 1000], ['calcium', 'calcium_100g', 1000],
  ['iron', 'iron_100g', 1000], ['potassium', 'potassium_100g', 1000], ['magnesium', 'magnesium_100g', 1000], ['zinc', 'zinc_100g', 1000],
  ['vitC', 'vitamin-c_100g', 1000], ['vitE', 'vitamin-e_100g', 1000], ['vitD', 'vitamin-d_100g', 1e6],
  ['thiamin', 'vitamin-b1_100g', 1000], ['riboflavin', 'vitamin-b2_100g', 1000], ['niacin', 'vitamin-pp_100g', 1000],
  ['b6', 'vitamin-b6_100g', 1000], ['b12', 'vitamin-b12_100g', 1e6], ['folate', 'vitamin-b9_100g', 1e6],
];

export interface MapResult {
  food?: FoodRecord;
  warnings: string[];
  /** Why the product cannot be used at all. */
  fatal?: string;
}

const SAFE_IMAGE = /^https:\/\/(images|static)\.openfoodfacts\.org\//;

export function mapOffProduct(p: Record<string, unknown>, nowIso: string): MapResult {
  const warnings: string[] = [];
  const code = str(p.code) ?? (num(p.code) !== undefined ? String(num(p.code)) : undefined);
  if (!code) return { warnings, fatal: 'Produk tidak memiliki kode barcode.' };
  const n = (p.nutriments && typeof p.nutriments === 'object' ? p.nutriments : {}) as Record<string, unknown>;

  const nutrients: Partial<Record<NutrientKey, number>> = {};
  const dataNotes: string[] = ['Data kontribusi komunitas Open Food Facts, bukan hasil uji laboratorium GiziKalk.'];

  const kcal = num(n['energy-kcal_100g']);
  const kj = num(n['energy-kj_100g']) ?? num(n['energy_100g']);
  if (kcal !== undefined && kcal >= 0) nutrients.energyKcal = kcal;
  else if (kj !== undefined && kj >= 0) {
    nutrients.energyKcal = kjToKcal(kj);
    dataNotes.push('Energi dikonversi dari kJ (1 kkal = 4,184 kJ).');
  }
  for (const [key, field, factor] of GRAM_FIELDS) {
    const v = num(n[field]);
    if (v !== undefined && v >= 0) nutrients[key] = v * factor;
  }
  if (nutrients.sodium === undefined) {
    const salt = num(n['salt_100g']);
    if (salt !== undefined && salt >= 0) {
      nutrients.sodium = (salt / 2.5) * 1000;
      dataNotes.push('Natrium dihitung dari kadar garam (garam ÷ 2,5).');
    }
  }

  if (Object.keys(nutrients).length === 0) {
    return { warnings, fatal: p.nutrition_data_per === 'serving'
      ? 'Produk ini hanya punya data gizi per sajian, bukan per 100 g/mL, sehingga tidak bisa dipakai.'
      : 'Produk ini belum memiliki data gizi di Open Food Facts.' };
  }
  if (nutrients.energyKcal !== undefined && (nutrients.energyKcal > 950 || nutrients.energyKcal < 0)) {
    return { warnings, fatal: `Nilai energi ${Math.round(nutrients.energyKcal)} kkal per 100 g tidak valid. Kemungkinan salah input di sumber.` };
  }
  if (nutrients.energyKcal === undefined) warnings.push('Energi tidak tersedia pada produk ini.');
  const missingMacros = (['protein', 'carbs', 'fat'] as const).filter((k) => nutrients[k] === undefined);
  if (missingMacros.length) warnings.push(`Data belum lengkap: ${missingMacros.map((k) => ({ protein: 'protein', carbs: 'karbohidrat', fat: 'lemak' })[k]).join(', ')} tidak tersedia (tidak dianggap nol).`);
  const macroSum = (nutrients.protein ?? 0) + (nutrients.carbs ?? 0) + (nutrients.fat ?? 0);
  if (macroSum > 105) warnings.push('Jumlah protein, karbohidrat, dan lemak melebihi 100 g per 100 g. Periksa label asli produk.');

  // Basis: per 100 mL for liquids, otherwise per 100 g.
  const unitHint = str(p.product_quantity_unit)?.toLowerCase();
  const qty = str(p.quantity)?.toLowerCase() ?? '';
  let basis: 'per100g' | 'per100ml' = 'per100g';
  if (unitHint === 'ml' || unitHint === 'l' || unitHint === 'cl' || /\d\s*(ml|cl|l)\b/.test(qty)) basis = 'per100ml';
  else if (unitHint !== 'g' && unitHint !== 'kg' && !/\d\s*(g|kg|mg)\b/.test(qty)) warnings.push('Satuan kemasan tidak diketahui, nilai dianggap per 100 g.');

  const servings: Serving[] = [];
  const sq = num(p.serving_quantity);
  if (sq !== undefined && sq > 0) {
    const sUnit = str(p.serving_quantity_unit)?.toLowerCase();
    const label = `1 sajian${str(p.serving_size) ? ` (${str(p.serving_size)})` : ''}`;
    const inMl = sUnit ? sUnit === 'ml' : basis === 'per100ml';
    servings.push(inMl ? { unit: 'serving', label, ml: sq, origin: 'package' } : { unit: 'serving', label, grams: sq, origin: 'package' });
  } else warnings.push('Ukuran sajian tidak dideklarasikan. Isi jumlah dalam gram atau mL.');

  const modified = num(p.last_modified_t);
  const sourceUpdated = modified !== undefined ? new Date(modified * 1000).toISOString() : undefined;
  if (sourceUpdated) dataNotes.push(`Terakhir diperbarui di Open Food Facts: ${sourceUpdated.slice(0, 10)}.`);
  else warnings.push('Waktu pembaruan data tidak tersedia.');

  const name = str(p.product_name_id) ?? str(p.product_name) ?? str(p.generic_name);
  if (!name) warnings.push('Nama produk kosong di sumber; memakai nomor barcode sebagai nama.');
  const img = str(p.image_front_small_url) ?? str(p.image_front_url);
  const ingredientsText = str(p.ingredients_text_id) ?? str(p.ingredients_text);
  const allergens = Array.isArray(p.allergens_tags)
    ? p.allergens_tags
        .filter((a): a is string => typeof a === 'string')
        .map((a) => a.replace(/^[a-z]{2}:/, '').replace(/-/g, ' '))
        .filter(Boolean)
    : undefined;
  const pq = num(p.product_quantity);
  const servingsPerPackage = pq && sq && sq > 0 ? Math.round((pq / sq) * 10) / 10 : undefined;
  const nutriScore = str(p.nutriscore_grade)?.toUpperCase();
  const novaGroup = num(p.nova_group);

  const food: FoodRecord = {
    id: `off:${code}`,
    nameId: name ?? `Produk ${code}`,
    category: 'packaged',
    state: 'packaged',
    basis,
    nutrients,
    source: { kind: 'OFF', datasetId: 'off-saved', datasetName: 'Open Food Facts (produk tersimpan)', reference: code, url: `${OFF_ORIGIN}/product/${code}` },
    quality: 'packaged',
    servings: servings.length ? servings : undefined,
    brand: str(p.brands),
    barcode: code,
    imageUrl: img && SAFE_IMAGE.test(img) ? img : undefined,
    ingredientsText,
    allergens: allergens?.length ? allergens : undefined,
    packageQuantity: str(p.quantity),
    servingsPerPackage,
    nutriScore,
    novaGroup,
    dataNotes,
    lastUpdated: nowIso,
    sourceUpdated,
  };
  return { food, warnings };
}

// ---------- network ----------

type FetchLike = (url: string, init?: { signal?: AbortSignal }) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;
export interface RequestOpts { signal?: AbortSignal; timeoutMs?: number; fetchImpl?: FetchLike; now?: () => number }

const cache = new Map<string, { at: number; value: unknown }>();
const CACHE_MS = 10 * 60 * 1000;
export const clearOffCache = () => cache.clear();

async function getJson(url: string, opts: RequestOpts): Promise<{ status: number; json: unknown }> {
  const now = opts.now ?? Date.now;
  const hit = cache.get(url);
  if (hit && now() - hit.at < CACHE_MS) return hit.value as { status: number; json: unknown };

  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, opts.timeoutMs ?? 12000);
  const onAbort = () => ctrl.abort();
  opts.signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const res = await (opts.fetchImpl ?? (fetch as unknown as FetchLike))(url, { signal: ctrl.signal });
    if (res.status === 429) throw new OffError('rate-limit', 'Terlalu banyak permintaan ke Open Food Facts. Tunggu sebentar lalu coba lagi.');
    if (!res.ok && res.status !== 404) throw new OffError('http', `Open Food Facts membalas dengan kesalahan ${res.status}. Coba lagi nanti.`);
    let json: unknown = {};
    try { json = await res.json(); } catch { if (res.status !== 404) throw new OffError('invalid', 'Balasan Open Food Facts tidak bisa dibaca.'); }
    const value = { status: res.status, json };
    cache.set(url, { at: now(), value });
    return value;
  } catch (e) {
    if (e instanceof OffError) throw e;
    if (timedOut) throw new OffError('timeout', 'Open Food Facts tidak merespons tepat waktu. Periksa koneksi lalu coba lagi.');
    if (opts.signal?.aborted) throw e;
    throw new OffError('network', 'Tidak bisa menjangkau Open Food Facts. Periksa koneksi internet Anda.');
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', onAbort);
  }
}

export type ProductLookup =
  | { status: 'found'; food: FoodRecord; warnings: string[] }
  | { status: 'unusable'; reason: string; warnings: string[] }
  | { status: 'not-found' };

export async function fetchProduct(rawCode: string, opts: RequestOpts = {}): Promise<ProductLookup & { gtinWarning?: string }> {
  const code = normalizeBarcode(rawCode);
  if (!/^\d{6,14}$/.test(code)) throw new OffError('invalid', 'Barcode harus berupa 6–14 angka.');
  const gtinWarning = isValidGtin(code) ? undefined : 'Angka pemeriksa barcode tidak cocok. Pastikan tidak ada salah ketik.';
  const { json } = await getJson(`${OFF_ORIGIN}/api/v3/product/${code}?fields=${FIELDS}`, opts);
  const body = (json && typeof json === 'object' ? json : {}) as Record<string, unknown>;
  const product = body.product as Record<string, unknown> | undefined;
  // Support both OFF API v3 ("success" / "product_found") and v2 (status === 1)
  const found = body.status === 'success' || body.status === 'success_with_warnings' || body.status === 1;
  if (!found || !product) return { status: 'not-found', gtinWarning };
  const mapped = mapOffProduct({ ...product, code: product.code ?? code }, new Date().toISOString());
  if (!mapped.food) return { status: 'unusable', reason: mapped.fatal ?? 'Data produk tidak bisa dipakai.', warnings: mapped.warnings, gtinWarning };
  return { status: 'found', food: mapped.food, warnings: mapped.warnings, gtinWarning };
}

export interface ProductHit { food?: FoodRecord; warnings: string[]; fatal?: string; code?: string; name?: string }

export async function searchProducts(query: string, opts: RequestOpts = {}): Promise<{ hits: ProductHit[]; total: number }> {
  const q = query.trim();
  if (q.length < 2) throw new OffError('invalid', 'Ketik minimal 2 huruf.');
  const url = `${OFF_ORIGIN}/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=20&fields=${FIELDS}`;
  const { json } = await getJson(url, opts);
  const body = (json && typeof json === 'object' ? json : {}) as { products?: unknown; count?: unknown };
  const list = Array.isArray(body.products) ? (body.products as Record<string, unknown>[]) : [];
  const nowIso = new Date().toISOString();
  const hits = list.map((p): ProductHit => {
    const m = mapOffProduct(p, nowIso);
    return { ...m, code: str(p.code), name: str(p.product_name_id) ?? str(p.product_name) };
  });
  return { hits, total: num(body.count) ?? hits.length };
}
