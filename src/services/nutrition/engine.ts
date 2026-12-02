/**
 * The ONE place where nutrition is calculated. UI code must call these functions and never
 * multiply nutrient values itself.
 *
 *   nutrient(amount)   = value per 100 g|mL × amount / 100
 *   recipe total       = Σ ingredient contributions (+ absorbed frying oil)
 *   per serving        = total / servings
 *   per 100 g finished = total / measured final weight × 100
 *
 * Missing nutrients stay missing (never 0). Rounding happens only in utils/format.ts.
 */
import type { DataQuality, FoodRecord, IngredientInput, NutrientKey, NutrientValues } from '../../types/nutrition';
import type { RecipeInput } from '../../types/app';
import { ALL_KEYS } from './nutrients';
import { checkQty, resolveAmount } from './units';

export interface Ctx {
  cupMl?: number;
}

export interface NutrientTotal {
  value: number;
  /** true when at least one contributor had no value for this nutrient, so `value` is a lower bound. */
  partial: boolean;
}
export type Totals = Partial<Record<NutrientKey, NutrientTotal>>;

export function scaleNutrients(values: NutrientValues, amount: number, per = 100): NutrientValues {
  const out: NutrientValues = {};
  if (!Number.isFinite(amount) || !Number.isFinite(per) || per <= 0) return out;
  for (const k of ALL_KEYS) {
    const v = values[k];
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    const s = (v * amount) / per;
    if (Number.isFinite(s)) out[k] = s;
  }
  return out;
}

export function scaleTotals(t: Totals, factor: number): Totals {
  const out: Totals = {};
  if (!Number.isFinite(factor) || factor < 0) return out;
  for (const k of ALL_KEYS) {
    const e = t[k];
    if (!e) continue;
    const v = e.value * factor;
    if (Number.isFinite(v)) out[k] = { value: v, partial: e.partial };
  }
  return out;
}

export interface AggregatePart {
  values: NutrientValues;
  /** Keys whose value in this part is itself only a lower bound. */
  incomplete?: readonly NutrientKey[];
  /** Inert parts (plain water, ice) add their listed values and never make a total "partial". */
  inert?: boolean;
}

export function aggregate(parts: readonly AggregatePart[]): Totals {
  const totals: Totals = {};
  for (const k of ALL_KEYS) {
    let sum = 0;
    let have = 0;
    let partial = false;
    for (const p of parts) {
      const v = p.values[k];
      if (typeof v === 'number' && Number.isFinite(v)) {
        sum += v;
        have += 1;
        if (p.incomplete?.includes(k)) partial = true;
      } else if (!p.inert) {
        partial = true;
      }
    }
    if (have > 0 && Number.isFinite(sum)) totals[k] = { value: sum, partial };
  }
  return totals;
}

export function totalsToValues(t: Totals): NutrientValues {
  const out: NutrientValues = {};
  for (const k of ALL_KEYS) {
    const e = t[k];
    if (e) out[k] = e.value;
  }
  return out;
}

export function partialKeys(t: Totals): NutrientKey[] {
  return ALL_KEYS.filter((k) => t[k]?.partial);
}

export interface IngredientResult {
  id: string;
  food: FoodRecord;
  ok: boolean;
  error?: string;
  amountG?: number;
  amountMl?: number;
  nutrients: NutrientValues;
  /** Nutrients the source record does not contain. */
  missing: NutrientKey[];
  /** A household measure, a user-supplied density/weight or an estimated oil amount was involved. */
  estimated: boolean;
  inert: boolean;
  notes: string[];
}

export function computeIngredient(input: IngredientInput, ctx: Ctx = {}): IngredientResult {
  const { food } = input;
  const base = { id: input.id, food, inert: !!food.inert, nutrients: {} as NutrientValues, missing: [] as NutrientKey[], estimated: false, notes: [] as string[] };
  const qtyError = checkQty(input.qty);
  if (qtyError) return { ...base, ok: false, error: qtyError };

  const r = resolveAmount(food, input.qty, input.unit, {
    cupMl: ctx.cupMl,
    weightBasis: input.weightBasis,
    overrideDensity: input.overrideDensity,
    overrideGramsPerUnit: input.overrideGramsPerUnit,
  });
  if (!r.ok) {
    if (food.inert) {
      return {
        ...base, ok: true, nutrients: scaleNutrients(food.nutrients, 0),
        notes: ['Berat tidak diketahui, tetapi bahan ini tidak menyumbang zat gizi.'],
      };
    }
    return { ...base, ok: false, error: r.error };
  }
  const missing = food.inert ? [] : ALL_KEYS.filter((k) => food.nutrients[k] === undefined);
  return {
    ...base, ok: true,
    amountG: r.amountG, amountMl: r.amountMl,
    nutrients: scaleNutrients(food.nutrients, r.basisAmount),
    missing, estimated: r.estimated, notes: r.notes,
  };
}

export interface RecipeResult {
  lines: IngredientResult[];
  oil?: IngredientResult;
  total: Totals;
  sumWeightG: number;
  sumWeightComplete: boolean;
  servings?: number;
  perServing?: Totals;
  per100g?: { totals: Totals; weightG: number; mode: 'measured' | 'sum-estimate' };
  per100gStatus: 'ok' | 'needs-final-weight' | 'invalid';
  per100ml?: { totals: Totals; volumeMl: number };
  per100mlStatus: 'ok' | 'needs-final-volume' | 'invalid';
  /** Share of total energy per line id (undefined when energy is unavailable). */
  energyShare: Record<string, number>;
  qualities: DataQuality[];
  estimated: boolean;
  warnings: string[];
  errors: string[];
  valid: boolean;
}

export function computeRecipe(input: RecipeInput, ctx: Ctx = {}): RecipeResult {
  const warnings: string[] = [];
  const errors: string[] = [];
  const lines = input.ingredients.map((i) => computeIngredient(i, ctx));
  const okLines = lines.filter((l) => l.ok);
  const badCount = lines.length - okLines.length;

  let oil: IngredientResult | undefined;
  const fo = input.fryingOil;
  if (fo && fo.absorbedG !== undefined) {
    if (Number.isNaN(fo.absorbedG) || !Number.isFinite(fo.absorbedG) || fo.absorbedG < 0) {
      errors.push('Minyak terserap harus berupa angka 0 atau lebih.');
    } else if (fo.absorbedG > 0) {
      if (fo.pouredG !== undefined && Number.isFinite(fo.pouredG) && fo.absorbedG > fo.pouredG) {
        errors.push('Minyak terserap tidak boleh lebih banyak dari minyak yang dituang.');
      } else {
        const r = computeIngredient({ id: '__oil__', food: fo.food, qty: fo.absorbedG, unit: 'g' }, ctx);
        if (r.ok) {
          oil = {
            ...r,
            estimated: r.estimated || !fo.measured,
            notes: [...r.notes, fo.measured ? 'Minyak terserap: terukur.' : 'Minyak terserap: perkiraan pengguna.'],
          };
        } else {
          errors.push(`Minyak: ${r.error}`);
        }
      }
    }
  }

  if (input.ingredients.length === 0 && !oil) errors.push('Belum ada bahan.');
  else if (okLines.length === 0 && !oil) errors.push('Belum ada bahan yang bisa dihitung.');
  if (badCount > 0) warnings.push(`${badCount} bahan belum bisa dihitung dan tidak masuk ke total.`);

  const counted = oil ? [...okLines, oil] : okLines;
  const total = aggregate(counted.map((l) => ({ values: l.nutrients, inert: l.inert })));

  const sumWeightG = counted.reduce((s, l) => s + (l.amountG ?? 0), 0);
  const sumWeightComplete = counted.length > 0 && counted.every((l) => l.amountG !== undefined || l.inert);

  let servings: number | undefined;
  if (input.servings === undefined) errors.push('Isi jumlah porsi.');
  else if (!Number.isFinite(input.servings) || input.servings <= 0) errors.push('Jumlah porsi harus lebih dari 0.');
  else servings = input.servings;
  const perServing = servings !== undefined ? scaleTotals(total, 1 / servings) : undefined;

  let per100g: RecipeResult['per100g'];
  let per100gStatus: RecipeResult['per100gStatus'] = 'needs-final-weight';
  if (input.finalWeightG !== undefined) {
    if (Number.isFinite(input.finalWeightG) && input.finalWeightG > 0) {
      per100g = { totals: scaleTotals(total, 100 / input.finalWeightG), weightG: input.finalWeightG, mode: 'measured' };
      per100gStatus = 'ok';
    } else {
      per100gStatus = 'invalid';
      errors.push('Berat akhir harus lebih dari 0.');
    }
  } else if (input.allowSumWeightEstimate && sumWeightComplete && sumWeightG > 0) {
    per100g = { totals: scaleTotals(total, 100 / sumWeightG), weightG: sumWeightG, mode: 'sum-estimate' };
    per100gStatus = 'ok';
    warnings.push('Per 100 g memakai jumlah berat bahan sebagai perkiraan. Perubahan kadar air saat memasak tidak diperhitungkan.');
  }

  let per100ml: RecipeResult['per100ml'];
  let per100mlStatus: RecipeResult['per100mlStatus'] = 'needs-final-volume';
  if (input.finalVolumeMl !== undefined) {
    if (Number.isFinite(input.finalVolumeMl) && input.finalVolumeMl > 0) {
      per100ml = { totals: scaleTotals(total, 100 / input.finalVolumeMl), volumeMl: input.finalVolumeMl };
      per100mlStatus = 'ok';
    } else {
      per100mlStatus = 'invalid';
      errors.push('Volume akhir harus lebih dari 0.');
    }
  }

  const energyShare: Record<string, number> = {};
  const totalEnergy = total.energyKcal?.value;
  if (totalEnergy !== undefined && totalEnergy > 0) {
    for (const l of counted) {
      const e = l.nutrients.energyKcal;
      if (e !== undefined) energyShare[l.id] = e / totalEnergy;
    }
  }

  const qualities = [...new Set(counted.filter((l) => !l.inert).map((l) => l.food.quality))];
  const estimated = counted.some((l) => l.estimated) || per100g?.mode === 'sum-estimate';

  return {
    lines, oil, total, sumWeightG, sumWeightComplete, servings, perServing,
    per100g, per100gStatus, per100ml, per100mlStatus, energyShare,
    qualities, estimated, warnings, errors,
    valid: errors.length === 0 && counted.length > 0,
  };
}

export interface CompareRow {
  key: NutrientKey;
  values: (number | undefined)[];
  /** Difference to the first food; undefined when either value is unavailable or bases differ. */
  deltas: (number | undefined)[];
}

export function compareFoods(foods: readonly FoodRecord[]): { basis: 'per100g' | 'per100ml' | 'mixed'; rows: CompareRow[] } {
  const bases = new Set(foods.map((f) => f.basis));
  const basis = bases.size > 1 ? 'mixed' : (foods[0]?.basis ?? 'per100g');
  const rows: CompareRow[] = [];
  for (const key of ALL_KEYS) {
    const values = foods.map((f) => f.nutrients[key]);
    if (values.every((v) => v === undefined)) continue;
    const first = values[0];
    const deltas = values.map((v, i) => (i === 0 || basis === 'mixed' || v === undefined || first === undefined ? undefined : v - first));
    rows.push({ key, values, deltas });
  }
  return { basis, rows };
}
