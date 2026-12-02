/**
 * Imports USDA FoodData Central JSON downloads (Foundation Foods, SR Legacy, Survey/FNDDS) and API search
 * responses. Nutrients are matched by their official USDA nutrient NUMBER, not by name. Branded foods are
 * skipped (use Open Food Facts for packaged products).
 */
import type { FoodRecord, NutrientKey, Serving, ServingUnit } from '../../types/nutrition';
import { kjToKcal } from '../nutrition/nutrients';
import { mapCategory, detectState } from './classify';
import { normUnit, sanityProblem, toStandardUnit, type ImportMeta, type ImportResult, type MassUnit } from './common';

const NUMBERS: Record<string, readonly string[]> = {
  protein: ['203'], fat: ['204'], carbs: ['205'], fiber: ['291'], sugar: ['269', '269.3'], addedSugar: ['539'],
  satFat: ['606'], transFat: ['605'], cholesterol: ['601'], water: ['255'], ash: ['207'],
  sodium: ['307'], calcium: ['301'], iron: ['303'], potassium: ['306'], magnesium: ['304'], zinc: ['309'], phosphorus: ['305'], copper: ['312'],
  vitA: ['320'], retinol: ['319'], betaCarotene: ['321'], vitC: ['401'], vitD: ['328'], vitE: ['323'],
  thiamin: ['404'], riboflavin: ['405'], niacin: ['406'], b6: ['415'], b12: ['418'], folate: ['435', '417'],
};
const ENERGY_KCAL = ['208', '957', '958'];
const ENERGY_KJ = '268';

interface RawNutrient { amount?: unknown; value?: unknown; unitName?: unknown; nutrientNumber?: unknown; nutrient?: { number?: unknown; unitName?: unknown } }
interface RawPortion { gramWeight?: unknown; amount?: unknown; modifier?: unknown; portionDescription?: unknown; measureUnit?: { name?: unknown } }
interface RawFood {
  fdcId?: unknown; fdc_id?: unknown; description?: unknown; dataType?: unknown; brandOwner?: unknown; publicationDate?: unknown;
  foodCategory?: unknown; wweiaFoodCategory?: { wweiaFoodCategoryDescription?: unknown };
  foodNutrients?: RawNutrient[]; foodPortions?: RawPortion[];
}

const asNum = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const asStr = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

function extractFoods(parsed: unknown): RawFood[] {
  if (Array.isArray(parsed)) return parsed as RawFood[];
  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if ('fdcId' in obj && 'foodNutrients' in obj) return [obj as RawFood];
    for (const key of ['FoundationFoods', 'SRLegacyFoods', 'SurveyFoods', 'foods']) {
      if (Array.isArray(obj[key])) return obj[key] as RawFood[];
    }
    const any = Object.values(obj).find((v) => Array.isArray(v) && v.some((x) => x && typeof x === 'object' && 'fdcId' in (x as object)));
    if (any) return any as RawFood[];
  }
  return [];
}

function portionUnit(p: RawPortion): { unit: ServingUnit; text: string } {
  const text = [asStr(p.measureUnit?.name) ?? '', asStr(p.modifier) ?? '', asStr(p.portionDescription) ?? ''].join(' ').toLowerCase();
  if (/tablespoon|tbsp/.test(text)) return { unit: 'tbsp', text };
  if (/teaspoon|tsp/.test(text)) return { unit: 'tsp', text };
  if (/\bcup\b/.test(text)) return { unit: 'cup', text };
  if (/slice/.test(text)) return { unit: 'slice', text };
  if (/medium|large|small|whole|piece|\bunit\b|\begg\b|fruit|each/.test(text)) return { unit: 'piece', text };
  return { unit: 'serving', text };
}

function readServings(portions: RawPortion[] | undefined): Serving[] {
  const out: Serving[] = [];
  const seen = new Set<string>();
  for (const p of portions ?? []) {
    const gw = asNum(p.gramWeight);
    if (gw === undefined || gw <= 0) continue;
    const amount = asNum(p.amount) && (asNum(p.amount) as number) > 0 ? (asNum(p.amount) as number) : 1;
    const { unit } = portionUnit(p);
    const unitName = asStr(p.measureUnit?.name);
    // The label always describes exactly ONE unit, because `grams` is grams per one unit.
    const described = amount === 1 ? asStr(p.portionDescription) : undefined;
    const label = described
      ?? ['1', unitName && unitName !== 'undetermined' ? unitName : undefined, asStr(p.modifier)].filter((x) => x !== undefined).join(' ');
    const key = `${unit}|${label}`;
    if (seen.has(key) || out.length >= 8) continue;
    seen.add(key);
    out.push({ unit, label, grams: gw / amount, origin: 'database' });
  }
  return out;
}

export function importUsdaJson(text: string, meta: ImportMeta): ImportResult {
  const notes: string[] = [];
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { return { foods: [], skipped: 0, notes, errors: ['Berkas JSON tidak valid.'] }; }
  const raw = extractFoods(parsed);
  if (raw.length === 0) return { foods: [], skipped: 0, notes, errors: ['Tidak ditemukan daftar makanan USDA (FoundationFoods / SRLegacyFoods / SurveyFoods / foods) di berkas ini.'] };

  const foods: FoodRecord[] = [];
  const seen = new Set<string>();
  const reasons: string[] = [];
  let skipped = 0;
  let branded = 0;

  for (const f of raw) {
    const description = asStr(f.description);
    const fdc = asNum(f.fdcId) ?? asNum(f.fdc_id);
    if (!description || fdc === undefined) { skipped += 1; continue; }
    if (f.brandOwner || f.dataType === 'Branded') { branded += 1; skipped += 1; continue; }

    const byNumber = new Map<string, { value: number; unit: ReturnType<typeof normUnit> }>();
    for (const n of f.foodNutrients ?? []) {
      const number = asStr(n.nutrient?.number) ?? asStr(n.nutrientNumber) ?? (asNum(n.nutrientNumber) !== undefined ? String(asNum(n.nutrientNumber)) : undefined);
      const amount = asNum(n.amount) ?? asNum(n.value);
      if (!number || amount === undefined || amount < 0) continue;
      const unitText = asStr(n.nutrient?.unitName) ?? asStr(n.unitName);
      byNumber.set(number, { value: amount, unit: unitText ? normUnit(unitText) : undefined });
    }

    const values: Partial<Record<NutrientKey, number>> = {};
    const dataNotes: string[] = [];
    for (const [key, numbers] of Object.entries(NUMBERS)) {
      for (const num of numbers) {
        const e = byNumber.get(num);
        if (!e) continue;
        const from: MassUnit | undefined = e.unit === 'g' || e.unit === 'mg' || e.unit === 'µg' ? e.unit : undefined;
        if (e.unit === 'kcal' || e.unit === 'kj') continue;
        const std = toStandardUnit(key as NutrientKey, e.value, from);
        if (std !== undefined && Number.isFinite(std)) { values[key as NutrientKey] = std; break; }
      }
    }
    const kcalNum = ENERGY_KCAL.find((n) => byNumber.has(n));
    if (kcalNum) {
      values.energyKcal = (byNumber.get(kcalNum) as { value: number }).value;
      if (kcalNum !== '208') dataNotes.push(`Energi diambil dari nutrien USDA nomor ${kcalNum} (faktor Atwater dari sumber), bukan dihitung ulang.`);
    } else if (byNumber.has(ENERGY_KJ)) {
      values.energyKcal = kjToKcal((byNumber.get(ENERGY_KJ) as { value: number }).value);
      dataNotes.push('Energi dikonversi dari kJ (1 kkal = 4,184 kJ).');
    }

    if (Object.keys(values).length === 0) { skipped += 1; if (reasons.length < 8) reasons.push(`${description}: tidak ada nilai gizi`); continue; }
    const problem = sanityProblem(values);
    if (problem) { skipped += 1; if (reasons.length < 8) reasons.push(`${description}: ${problem}`); continue; }

    const group = typeof f.foodCategory === 'string' ? f.foodCategory
      : asStr((f.foodCategory as { description?: unknown } | undefined)?.description) ?? asStr(f.wweiaFoodCategory?.wweiaFoodCategoryDescription);
    let id = `${meta.datasetId}:${fdc}`;
    if (seen.has(id)) id = `${id}-${seen.size}`;
    seen.add(id);

    foods.push({
      id,
      nameId: description,
      nameEn: description,
      category: mapCategory(group, description),
      state: detectState(description),
      basis: 'per100g',
      nutrients: values,
      source: {
        kind: 'USDA',
        datasetId: meta.datasetId,
        datasetName: meta.datasetName,
        reference: String(fdc),
        version: meta.version,
        page: asStr(f.dataType),
        url: `https://fdc.nal.usda.gov/food-details/${fdc}/nutrients`,
      },
      quality: 'verified',
      servings: readServings(f.foodPortions),
      dataNotes: dataNotes.length ? dataNotes : undefined,
      lastUpdated: meta.now,
      sourceUpdated: asStr(f.publicationDate),
    });
  }

  for (const food of foods) if (food.servings?.length === 0) delete food.servings;
  if (branded) notes.push(`${branded} produk "Branded" dilewati. Untuk produk kemasan gunakan pencarian Open Food Facts.`);
  const other = skipped - branded;
  if (other > 0) notes.push(`${other} data dilewati${reasons.length ? `: ${reasons.join('; ')}` : ''}.`);
  notes.push('Nama makanan USDA tetap dalam bahasa Inggris seperti pada sumber. Pencarian bahasa Indonesia dibantu kamus kata.');
  return { foods, skipped, notes, errors: foods.length === 0 ? ['Tidak ada makanan yang bisa diimpor.'] : [] };
}
