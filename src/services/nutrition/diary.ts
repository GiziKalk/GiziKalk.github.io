import type { DiaryEntry } from '../../types/app';
import type { NutrientValues } from '../../types/nutrition';
import { aggregate, scaleNutrients, type Totals } from './engine';

export function entryNutrients(e: DiaryEntry): NutrientValues {
  return scaleNutrients(e.basis.values, e.amount, e.basis.per);
}

export function totalsFor(entries: readonly DiaryEntry[]): Totals {
  return aggregate(entries.map((e) => ({ values: entryNutrients(e), incomplete: e.partialKeys })));
}

/**
 * Share of macro energy from protein / carbohydrate / fat using Atwater factors 4 / 4 / 9 kcal per g.
 * This is a presentation helper only. It is an estimate and never replaces the source's energy value.
 */
export function macroEnergyShare(t: Totals): { protein: number; carbs: number; fat: number; kcal: { protein: number; carbs: number; fat: number } } | undefined {
  const p = t.protein?.value;
  const c = t.carbs?.value;
  const f = t.fat?.value;
  if (p === undefined || c === undefined || f === undefined) return undefined;
  const kcal = { protein: p * 4, carbs: c * 4, fat: f * 9 };
  const sum = kcal.protein + kcal.carbs + kcal.fat;
  if (sum <= 0) return undefined;
  return { protein: kcal.protein / sum, carbs: kcal.carbs / sum, fat: kcal.fat / sum, kcal };
}

export function groupByDate(entries: readonly DiaryEntry[]): Map<string, DiaryEntry[]> {
  const m = new Map<string, DiaryEntry[]>();
  for (const e of entries) {
    const list = m.get(e.date);
    if (list) list.push(e); else m.set(e.date, [e]);
  }
  for (const list of m.values()) list.sort((a, b) => a.time.localeCompare(b.time) || a.createdAt.localeCompare(b.createdAt));
  return m;
}
