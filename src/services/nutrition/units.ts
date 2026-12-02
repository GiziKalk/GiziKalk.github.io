import type { FoodRecord, Serving, ServingUnit, UnitSel } from '../../types/nutrition';
import { fmtNum } from '../../utils/format';

export const MAX_QTY = 1e7;
export const DEFAULT_CUP_ML = 250;
const TSP_ML = 5;
const TBSP_ML = 15;

export const SERVING_UNITS: readonly ServingUnit[] = ['piece', 'slice', 'tbsp', 'tsp', 'cup', 'serving'];
export type PlainUnit = 'g' | 'kg' | 'ml' | 'l' | ServingUnit;

export const UNIT_LABEL: Record<PlainUnit, string> = {
  g: 'gram', kg: 'kilogram', ml: 'mililiter', l: 'liter',
  piece: 'buah', slice: 'iris', tbsp: 'sendok makan', tsp: 'sendok teh', cup: 'cangkir', serving: 'porsi',
};
export const UNIT_SHORT: Record<PlainUnit, string> = {
  g: 'g', kg: 'kg', ml: 'mL', l: 'L', piece: 'buah', slice: 'iris', tbsp: 'sdm', tsp: 'sdt', cup: 'cangkir', serving: 'porsi',
};
export const ORIGIN_LABEL: Record<Serving['origin'], string> = {
  database: 'tabel porsi basis data',
  package: 'deklarasi kemasan',
  user: 'diisi pengguna',
};

export const isServingSel = (u: UnitSel): u is `s${number}` => /^s\d+$/.test(u);
export const unitLabel = (u: UnitSel): string => (isServingSel(u) ? 'ukuran porsi' : UNIT_LABEL[u]);

export interface ResolveOpts {
  cupMl?: number;
  weightBasis?: 'edible' | 'gross';
  overrideDensity?: number;
  overrideGramsPerUnit?: number;
}

export type Resolved =
  | { ok: true; basisAmount: number; amountG?: number; amountMl?: number; estimated: boolean; notes: string[] }
  | { ok: false; error: string };

const fail = (error: string): Resolved => ({ ok: false, error });
const positive = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

/** Returns an error message for an unusable quantity, or undefined when the quantity is fine. */
export function checkQty(qty: number | undefined): string | undefined {
  if (qty === undefined) return 'Isi jumlah terlebih dahulu.';
  if (typeof qty !== 'number' || Number.isNaN(qty)) return 'Jumlah harus berupa angka.';
  if (!Number.isFinite(qty)) return 'Jumlah tidak valid.';
  if (qty < 0) return 'Jumlah tidak boleh negatif.';
  if (qty === 0) return 'Jumlah harus lebih dari 0.';
  if (qty > MAX_QTY) return 'Jumlah terlalu besar.';
  return undefined;
}

/**
 * Converts "qty × unit" into the amount in the food's own basis (grams for per100g foods,
 * millilitres for per100ml foods). It NEVER assumes 1 mL = 1 g: crossing between mass and
 * volume needs a source-documented density or one the user typed in explicitly.
 */
export function resolveAmount(food: FoodRecord, qty: number | undefined, unit: UnitSel, opts: ResolveOpts = {}): Resolved {
  const bad = checkQty(qty);
  if (bad) return fail(bad);
  const q = qty as number;
  const cupMl = positive(opts.cupMl) ? opts.cupMl : DEFAULT_CUP_ML;
  const notes: string[] = [];
  let estimated = false;
  let g: number | undefined;
  let ml: number | undefined;

  const useServing = (sv: Serving) => {
    if (positive(sv.grams)) g = q * sv.grams;
    else if (positive(sv.ml)) ml = q * sv.ml;
    else return false;
    if (sv.origin !== 'package') estimated = true;
    notes.push(`${sv.label} = ${positive(sv.grams) ? `${fmtNum(sv.grams, 2)} g` : `${fmtNum(sv.ml as number, 2)} mL`} (${ORIGIN_LABEL[sv.origin]}).`);
    return true;
  };

  if (unit === 'g') g = q;
  else if (unit === 'kg') g = q * 1000;
  else if (unit === 'ml') ml = q;
  else if (unit === 'l') ml = q * 1000;
  else if (isServingSel(unit)) {
    const sv = food.servings?.[Number(unit.slice(1))];
    if (!sv || !useServing(sv)) return fail('Ukuran porsi ini tidak ditemukan pada data bahan.');
  } else {
    const label = UNIT_LABEL[unit];
    if (opts.overrideGramsPerUnit !== undefined) {
      if (!positive(opts.overrideGramsPerUnit)) return fail(`Berat per ${label} harus lebih dari 0.`);
      g = q * opts.overrideGramsPerUnit;
      estimated = true;
      notes.push(`1 ${label} = ${fmtNum(opts.overrideGramsPerUnit, 2)} g (diisi pengguna).`);
    } else {
      const sv = food.servings?.find((s) => s.unit === unit);
      if (sv && useServing(sv)) {
        // documented serving found
      } else if (unit === 'tsp' || unit === 'tbsp' || unit === 'cup') {
        const perUnit = unit === 'tsp' ? TSP_ML : unit === 'tbsp' ? TBSP_ML : cupMl;
        ml = q * perUnit;
        estimated = true;
        notes.push(`1 ${label} = ${fmtNum(perUnit, 1)} mL (ukuran metrik).`);
      } else {
        return fail(`Berat per ${label} belum diketahui. Isi berat per ${label} (gram) atau gunakan gram.`);
      }
    }
  }

  // Gross weight → edible weight using the documented BDD (edible portion) of the record.
  if (opts.weightBasis === 'gross' && g !== undefined) {
    const bdd = food.ediblePercent;
    if (!positive(bdd) || bdd > 100) return fail('BDD (bagian dapat dimakan) tidak tersedia untuk bahan ini, jadi berat kotor tidak bisa dikoreksi.');
    g = (g * bdd) / 100;
    notes.push(`Berat kotor × BDD ${fmtNum(bdd, 1)}% = berat dapat dimakan.`);
  }

  const density = (): number | string => {
    if (opts.overrideDensity !== undefined) {
      if (!positive(opts.overrideDensity)) return 'Kerapatan harus lebih dari 0 g/mL.';
      estimated = true;
      notes.push(`Kerapatan ${fmtNum(opts.overrideDensity, 3)} g/mL (diisi pengguna).`);
      return opts.overrideDensity;
    }
    if (positive(food.densityGPerMl)) {
      notes.push(`Kerapatan ${fmtNum(food.densityGPerMl, 3)} g/mL (dari sumber data).`);
      return food.densityGPerMl;
    }
    return 'Kerapatan (g/mL) bahan ini tidak tersedia, sehingga mL dan gram tidak bisa saling diubah. Masukkan jumlah dengan satuan yang sama dengan basis data atau isi kerapatan.';
  };

  if (food.basis === 'per100g') {
    if (g === undefined) {
      const d = density();
      if (typeof d === 'string') return fail(d);
      g = (ml as number) * d;
    }
    if (!Number.isFinite(g)) return fail('Hasil konversi tidak valid.');
    return { ok: true, basisAmount: g, amountG: g, amountMl: ml, estimated, notes };
  }
  if (ml === undefined) {
    const d = density();
    if (typeof d === 'string') return fail(d);
    ml = (g as number) / d;
  }
  if (!Number.isFinite(ml)) return fail('Hasil konversi tidak valid.');
  return { ok: true, basisAmount: ml, amountG: g, amountMl: ml, estimated, notes };
}

export const defaultUnit = (food: FoodRecord): UnitSel => (food.basis === 'per100ml' ? 'ml' : 'g');

/** Units offered for one food: plain units, the food's documented servings, then household measures. */
export function unitOptions(food: FoodRecord): { value: UnitSel; label: string }[] {
  const out: { value: UnitSel; label: string }[] = [
    { value: 'g', label: 'gram (g)' }, { value: 'kg', label: 'kilogram (kg)' },
    { value: 'ml', label: 'mililiter (mL)' }, { value: 'l', label: 'liter (L)' },
  ];
  (food.servings ?? []).forEach((s, i) => {
    const size = s.grams !== undefined ? `${fmtNum(s.grams, 1)} g` : s.ml !== undefined ? `${fmtNum(s.ml, 1)} mL` : '';
    out.push({ value: `s${i}`, label: `${s.label}${size ? ` (≈ ${size})` : ''}` });
  });
  for (const u of SERVING_UNITS) out.push({ value: u, label: UNIT_LABEL[u] });
  return out;
}
