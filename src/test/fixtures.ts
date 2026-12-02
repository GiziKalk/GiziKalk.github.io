import type { FoodRecord, IngredientInput, UnitSel } from '../types/nutrition';

/** SYNTHETIC test foods. The numbers exist only to exercise the maths; they are not real nutrition data. */
export function makeFood(o: Partial<FoodRecord> = {}): FoodRecord {
  return {
    id: 'test:a',
    nameId: 'Bahan Uji A',
    category: 'other',
    state: 'raw',
    basis: 'per100g',
    nutrients: { energyKcal: 150, protein: 10, carbs: 20, fat: 5 },
    source: { kind: 'USER' },
    quality: 'user',
    lastUpdated: '2026-01-01T00:00:00.000Z',
    ...o,
  };
}

let n = 0;
export function ing(food: FoodRecord, qty: number | undefined, unit: UnitSel = 'g', extra: Partial<IngredientInput> = {}): IngredientInput {
  n += 1;
  return { id: `i${n}`, food, qty, unit, ...extra };
}
