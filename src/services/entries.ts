import type { DiaryEntry, QtyState } from '../types/app';
import type { DataQuality, FoodRecord } from '../types/nutrition';
import { sourceText } from '../components/nutrition/badges';
import { computeIngredient, partialKeys, totalsToValues, type RecipeResult } from './nutrition/engine';
import { UNIT_LABEL, isServingSel } from './nutrition/units';
import { fmtNum } from '../utils/format';

export type When = { date: string; time: string; meal: string; note?: string };
export type NewEntry = Omit<DiaryEntry, 'id' | 'createdAt'>;

export function describeQty(food: FoodRecord, q: QtyState): string {
  if (q.qty === undefined) return '';
  if (isServingSel(q.unit)) return `${fmtNum(q.qty, 2)} × ${food.servings?.[Number(q.unit.slice(1))]?.label ?? 'porsi'}`;
  const short: Record<string, string> = { g: 'g', kg: 'kg', ml: 'mL', l: 'L' };
  return `${fmtNum(q.qty, 2)} ${short[q.unit] ?? UNIT_LABEL[q.unit]}`;
}

export function entryFromFood(food: FoodRecord, q: QtyState, cupMl: number, when: When): { entry: NewEntry } | { error: string } {
  const res = computeIngredient({ id: 'e', food, ...q }, { cupMl });
  if (!res.ok) return { error: res.error ?? 'Jumlah belum valid.' };
  const amount = food.basis === 'per100g' ? res.amountG : res.amountMl;
  if (amount === undefined || !(amount > 0)) return { error: 'Jumlah belum valid. Isi jumlah dan satuan yang bisa dihitung.' };
  return {
    entry: {
      ...when,
      name: food.nameId,
      kind: food.quality === 'packaged' ? 'product' : food.custom ? 'custom' : 'food',
      basis: { values: food.nutrients, unit: food.basis === 'per100g' ? 'g' : 'ml', per: 100 },
      amount,
      measure: describeQty(food, q) || undefined,
      quality: food.quality,
      estimated: res.estimated,
      sourceLabel: sourceText(food.source),
      foodId: food.id,
    },
  };
}

/** The label a composite result deserves: it is only as good as its weakest ingredient. */
export function recipeQuality(r: RecipeResult): DataQuality {
  if (r.estimated) return 'estimated';
  if (r.qualities.includes('user')) return 'user';
  if (r.qualities.includes('packaged')) return 'packaged';
  return 'verified';
}

export function entryFromRecipe(name: string, recipeId: string | undefined, r: RecipeResult, servings: number, when: When): { entry: NewEntry } | { error: string } {
  if (!r.perServing || !r.valid) return { error: 'Resep belum valid. Perbaiki bahan, jumlah porsi, atau berat akhir terlebih dahulu.' };
  if (!Number.isFinite(servings) || servings <= 0) return { error: 'Jumlah porsi harus lebih dari 0.' };
  return {
    entry: {
      ...when,
      name,
      kind: 'recipe',
      basis: { values: totalsToValues(r.perServing), unit: 'serving', per: 1 },
      amount: servings,
      partialKeys: partialKeys(r.perServing),
      quality: recipeQuality(r),
      estimated: r.estimated,
      sourceLabel: `Resep dari ${r.lines.filter((l) => l.ok).length} bahan`,
      recipeId,
    },
  };
}

export const amountText = (e: DiaryEntry): string => {
  const unit = e.basis.unit === 'serving' ? 'porsi' : e.basis.unit === 'ml' ? 'mL' : 'g';
  const base = `${fmtNum(e.amount, e.basis.unit === 'serving' ? 2 : 0)} ${unit}`;
  return e.measure && e.basis.unit !== 'serving' ? `${e.measure} (${base})` : base;
};
