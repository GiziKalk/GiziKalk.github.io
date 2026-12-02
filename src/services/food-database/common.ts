import type { FoodRecord, NutrientKey } from '../../types/nutrition';
import { NUTRIENT_BY_KEY, type NutrientUnit } from '../nutrition/nutrients';

export interface ImportMeta {
  datasetId: string;
  datasetName: string;
  version?: string;
  now: string;
}

export interface ImportResult {
  foods: FoodRecord[];
  skipped: number;
  notes: string[];
  errors: string[];
}

export type MassUnit = 'g' | 'mg' | 'µg';
const TO_MICROGRAM: Record<MassUnit, number> = { g: 1_000_000, mg: 1000, 'µg': 1 };

export function normUnit(raw: string): MassUnit | 'kcal' | 'kj' | undefined {
  const s = raw.trim().toLowerCase().replace(/μ/g, 'µ');
  if (s === 'g' || s === 'gr' || s === 'gram') return 'g';
  if (s === 'mg') return 'mg';
  if (s === 'µg' || s === 'ug' || s === 'mcg') return 'µg';
  if (s === 'kcal' || s === 'kkal' || s === 'kal' || s === 'cal') return 'kcal';
  if (s === 'kj' || s === 'kilojoule') return 'kj';
  return undefined;
}

export function convertMass(v: number, from: MassUnit, to: MassUnit): number {
  return (v * TO_MICROGRAM[from]) / TO_MICROGRAM[to];
}

/** Converts a value given in `from` into the nutrient's standard unit. Returns undefined if the units are incompatible. */
export function toStandardUnit(key: NutrientKey, v: number, from: MassUnit | undefined): number | undefined {
  const std: NutrientUnit = NUTRIENT_BY_KEY[key].unit;
  if (std === 'kcal') return v;
  if (!from) return v;
  return convertMass(v, from, std);
}

export interface ParsedValue {
  value?: number;
  note?: 'trace' | 'invalid' | 'below' | 'negative';
}

const MISSING = new Set(['', '-', '–', '—', 'nd', 'n/d', 'na', 'n/a', 'null', 'nan', 'tad', '?', 'undefined']);

/** "12,5" → 12.5, "-" / "nd" → missing, "tr" → trace (missing, flagged). Never produces 0 from a non-number. */
export function parseValue(raw: unknown): ParsedValue {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return { note: 'invalid' };
    return raw < 0 ? { note: 'negative' } : { value: raw };
  }
  if (raw === null || raw === undefined) return {};
  let s = String(raw).trim().toLowerCase();
  if (MISSING.has(s)) return {};
  if (s === 'tr' || s === 'trace' || s === 'jejak') return { note: 'trace' };
  if (s.startsWith('<')) return { note: 'below' };
  s = s.replace(/\s+/g, '');
  if (/^-?\d+(\.\d{3})*,\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d+(,\d{3})*\.\d+$/.test(s)) s = s.replace(/,/g, '');
  else if (/^-?\d+,\d+$/.test(s)) s = s.replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(s) && !/^-?\.\d+$/.test(s)) return { note: 'invalid' };
  const n = Number(s);
  if (!Number.isFinite(n)) return { note: 'invalid' };
  return n < 0 ? { note: 'negative' } : { value: n };
}

/** Physical limits per 100 g. A row that breaks them is skipped rather than imported with a wrong number. */
export function sanityProblem(n: Partial<Record<NutrientKey, number>>): string | undefined {
  for (const k of ['protein', 'fat', 'carbs', 'water'] as const) {
    const v = n[k];
    if (v !== undefined && v > 100.5) return `${NUTRIENT_BY_KEY[k].label} ${v} g per 100 g melebihi batas fisik`;
  }
  if (n.energyKcal !== undefined && n.energyKcal > 1000) return `energi ${Math.round(n.energyKcal)} kkal per 100 g tidak masuk akal`;
  return undefined;
}
