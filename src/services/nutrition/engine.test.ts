import { describe, expect, it } from 'vitest';
import { aggregate, compareFoods, computeIngredient, computeRecipe, partialKeys, scaleNutrients, scaleTotals } from './engine';
import { entryNutrients, macroEnergyShare, totalsFor } from './diary';
import { ICE, WATER } from '../food-database/builtin';
import { ing, makeFood } from '../../test/fixtures';
import type { DiaryEntry, RecipeInput } from '../../types/app';

const A = makeFood(); // 150 kcal, P10, C20, F5 per 100 g
const B = makeFood({ id: 'test:b', nameId: 'Bahan Uji B', nutrients: { energyKcal: 400, protein: 2, carbs: 90, fat: 0, fiber: 3 } });
const OIL = makeFood({ id: 'test:oil', nameId: 'Minyak Uji', nutrients: { energyKcal: 900, fat: 100, protein: 0, carbs: 0 } });
const MILK = makeFood({ id: 'test:milk', nameId: 'Susu Uji', basis: 'per100ml', nutrients: { energyKcal: 60, protein: 3, carbs: 5, fat: 3, calcium: 120 } });
const SYRUP = makeFood({ id: 'test:syrup', nameId: 'Sirup Uji', basis: 'per100ml', nutrients: { energyKcal: 300, protein: 0, carbs: 75, fat: 0, sugar: 75 } });
const COFFEE = makeFood({ id: 'test:coffee', nameId: 'Kopi Uji', nutrients: { energyKcal: 300, protein: 12, carbs: 40, fat: 10 } });

const recipe = (over: Partial<RecipeInput> = {}): RecipeInput => ({ kind: 'food', ingredients: [], servings: 1, ...over });

describe('scaleNutrients — standard calculation', () => {
  it('100 g keeps the per-100 g values', () => {
    expect(scaleNutrients(A.nutrients, 100).energyKcal).toBe(150);
  });
  it('200 g of 150 kcal/100 g is 300 kcal (150 × 200 / 100)', () => {
    const r = scaleNutrients(A.nutrients, 200);
    expect(r.energyKcal).toBe(300);
    expect(r.protein).toBe(20);
    expect(r.carbs).toBe(40);
    expect(r.fat).toBe(10);
  });
  it('fractional portions', () => {
    expect(scaleNutrients(A.nutrients, 37.5).energyKcal).toBeCloseTo(56.25, 10);
  });
  it('a missing nutrient stays missing, a real zero stays zero', () => {
    const r = scaleNutrients({ energyKcal: 10, sugar: 0 }, 250);
    expect('fiber' in r).toBe(false);
    expect(r.sugar).toBe(0);
  });
  it('never returns NaN or Infinity', () => {
    expect(scaleNutrients(A.nutrients, Number.NaN)).toEqual({});
    expect(scaleNutrients(A.nutrients, Number.POSITIVE_INFINITY)).toEqual({});
    expect(scaleNutrients(A.nutrients, 10, 0)).toEqual({});
  });
});

describe('aggregate', () => {
  it('sums and marks partial when a contributor lacks the nutrient', () => {
    const t = aggregate([{ values: { fiber: 2, energyKcal: 10 } }, { values: { energyKcal: 5 } }]);
    expect(t.energyKcal).toEqual({ value: 15, partial: false });
    expect(t.fiber).toEqual({ value: 2, partial: true });
  });
  it('a nutrient nobody has is unavailable, not zero', () => {
    expect(aggregate([{ values: { energyKcal: 1 } }]).fiber).toBeUndefined();
  });
  it('inert parts never make a total partial', () => {
    const t = aggregate([{ values: { calcium: 100 } }, { values: { energyKcal: 0 }, inert: true }]);
    expect(t.calcium).toEqual({ value: 100, partial: false });
  });
  it('propagates incompleteness of a part', () => {
    const t = aggregate([{ values: { fiber: 2 }, incomplete: ['fiber'] }, { values: { fiber: 1 } }]);
    expect(t.fiber).toEqual({ value: 3, partial: true });
  });
  it('scaleTotals keeps partial flags', () => {
    const s = scaleTotals({ fiber: { value: 4, partial: true } }, 0.5);
    expect(s.fiber).toEqual({ value: 2, partial: true });
    expect(partialKeys(s)).toEqual(['fiber']);
  });
});

describe('computeIngredient', () => {
  it('computes and reports missing nutrients', () => {
    const r = computeIngredient(ing(A, 200));
    expect(r.ok).toBe(true);
    expect(r.nutrients.energyKcal).toBe(300);
    expect(r.missing).toContain('fiber');
    expect(r.missing).not.toContain('protein');
  });
  it.each([[-1], [0], [Number.NaN], [undefined], [Number.POSITIVE_INFINITY]])('rejects quantity %s', (q) => {
    const r = computeIngredient(ing(A, q as number | undefined));
    expect(r.ok).toBe(false);
    expect(r.nutrients).toEqual({});
  });
  it('inert foods accept any unit without a conversion error', () => {
    const r = computeIngredient(ing(ICE, 3, 'piece'));
    expect(r.ok).toBe(true);
    expect(r.nutrients.energyKcal).toBe(0);
    expect(r.amountG).toBeUndefined();
  });
  it('still rejects a bad quantity for inert foods', () => {
    expect(computeIngredient(ing(ICE, -2)).ok).toBe(false);
  });
});

describe('computeRecipe — multi-ingredient', () => {
  const lines = [ing(A, 200), ing(B, 50)]; // A: 300 kcal, B: 200 kcal
  it('sums ingredient contributions', () => {
    const r = computeRecipe(recipe({ ingredients: lines }));
    expect(r.total.energyKcal?.value).toBeCloseTo(500, 10);
    expect(r.total.protein?.value).toBeCloseTo(21, 10);
    expect(r.total.carbs?.value).toBeCloseTo(85, 10);
    expect(r.sumWeightG).toBe(250);
    expect(r.valid).toBe(true);
  });
  it('fiber is partial because ingredient A has no fiber data', () => {
    const r = computeRecipe(recipe({ ingredients: lines }));
    expect(r.total.fiber).toEqual({ value: 1.5, partial: true });
  });
  it('divides by servings', () => {
    const r = computeRecipe(recipe({ ingredients: lines, servings: 4 }));
    expect(r.perServing?.energyKcal?.value).toBeCloseTo(125, 10);
  });
  it('per 100 g of finished food needs a measured final weight', () => {
    const r = computeRecipe(recipe({ ingredients: lines }));
    expect(r.per100gStatus).toBe('needs-final-weight');
    expect(r.per100g).toBeUndefined();
  });
  it('per 100 g = total / final weight × 100', () => {
    const r = computeRecipe(recipe({ ingredients: lines, finalWeightG: 180 }));
    expect(r.per100gStatus).toBe('ok');
    expect(r.per100g?.mode).toBe('measured');
    expect(r.per100g?.totals.energyKcal?.value).toBeCloseTo((500 / 180) * 100, 10);
  });
  it('the sum-of-ingredients alternative is only used on request and is labelled an estimate', () => {
    const r = computeRecipe(recipe({ ingredients: lines, allowSumWeightEstimate: true }));
    expect(r.per100g?.mode).toBe('sum-estimate');
    expect(r.per100g?.totals.energyKcal?.value).toBeCloseTo(200, 10);
    expect(r.estimated).toBe(true);
    expect(r.warnings.join(' ')).toContain('perkiraan');
  });
  it('a measured final weight wins over the estimate flag', () => {
    const r = computeRecipe(recipe({ ingredients: lines, finalWeightG: 200, allowSumWeightEstimate: true }));
    expect(r.per100g?.mode).toBe('measured');
  });
  it('custom serving weight from per-100 g values', () => {
    const r = computeRecipe(recipe({ ingredients: lines, finalWeightG: 250 }));
    const custom = scaleTotals(r.per100g!.totals, 75 / 100);
    expect(custom.energyKcal?.value).toBeCloseTo(150, 10);
  });
  it('the same food added twice is counted once per line, and shares add up to 1', () => {
    const r = computeRecipe(recipe({ ingredients: [ing(A, 100), ing(A, 100), ing(B, 50)] }));
    expect(r.total.energyKcal?.value).toBeCloseTo(500, 10);
    const sum = Object.values(r.energyShare).reduce((s, x) => s + x, 0);
    expect(sum).toBeCloseTo(1, 10);
  });
  it('ignores invalid lines but says so', () => {
    const r = computeRecipe(recipe({ ingredients: [ing(A, 100), ing(B, -3)] }));
    expect(r.total.energyKcal?.value).toBe(150);
    expect(r.warnings.join(' ')).toContain('1 bahan');
  });
  it('empty recipe has no NaN and is invalid', () => {
    const r = computeRecipe(recipe());
    expect(r.valid).toBe(false);
    expect(r.errors).toContain('Belum ada bahan.');
    expect(r.total).toEqual({});
  });
  it('rejects servings ≤ 0, empty servings, and a bad final weight', () => {
    const base = { ingredients: lines };
    expect(computeRecipe(recipe({ ...base, servings: 0 })).perServing).toBeUndefined();
    expect(computeRecipe(recipe({ ...base, servings: undefined })).valid).toBe(false);
    const r = computeRecipe(recipe({ ...base, finalWeightG: 0 }));
    expect(r.per100gStatus).toBe('invalid');
    expect(r.valid).toBe(false);
  });
  it('every value stays finite', () => {
    const r = computeRecipe(recipe({ ingredients: lines, servings: 3, finalWeightG: 1e-9 }));
    for (const t of [r.total, r.perServing!, r.per100g!.totals]) {
      for (const e of Object.values(t)) expect(Number.isFinite(e.value)).toBe(true);
    }
  });
});

describe('computeRecipe — frying oil', () => {
  const food = [ing(B, 100)]; // 400 kcal
  it('counts only the absorbed oil, never the poured oil', () => {
    const r = computeRecipe(recipe({ ingredients: food, fryingOil: { food: OIL, pouredG: 30, absorbedG: 12, measured: true } }));
    expect(r.total.energyKcal?.value).toBeCloseTo(400 + 108, 10); // 12 g × 9 kcal/g
    expect(r.total.fat?.value).toBeCloseTo(12, 10);
    expect(r.estimated).toBe(false);
  });
  it('an unmeasured amount is labelled as an estimate', () => {
    const r = computeRecipe(recipe({ ingredients: food, fryingOil: { food: OIL, absorbedG: 12, measured: false } }));
    expect(r.estimated).toBe(true);
    expect(r.oil?.notes.join(' ')).toContain('perkiraan');
  });
  it('rejects absorbed > poured and leaves the oil out of the total', () => {
    const r = computeRecipe(recipe({ ingredients: food, fryingOil: { food: OIL, pouredG: 10, absorbedG: 20, measured: true } }));
    expect(r.errors.join(' ')).toContain('Minyak terserap');
    expect(r.oil).toBeUndefined();
    expect(r.total.energyKcal?.value).toBe(400);
    expect(r.valid).toBe(false);
  });
  it('zero absorbed oil adds nothing', () => {
    const r = computeRecipe(recipe({ ingredients: food, fryingOil: { food: OIL, pouredG: 50, absorbedG: 0, measured: true } }));
    expect(r.total.energyKcal?.value).toBe(400);
    expect(r.valid).toBe(true);
  });
  it('rejects a negative absorbed amount', () => {
    expect(computeRecipe(recipe({ ingredients: food, fryingOil: { food: OIL, absorbedG: -1, measured: true } })).valid).toBe(false);
  });
});

describe('computeRecipe — beverages', () => {
  const latte = [
    ing(COFFEE, 2), // 6 kcal
    ing(MILK, 150, 'ml'), // 90 kcal
    ing(SYRUP, 15, 'ml'), // 45 kcal
    ing(WATER, 100, 'ml'),
    ing(ICE, 120, 'g'),
  ];
  it('water and ice add exactly zero and do not make anything partial', () => {
    const r = computeRecipe(recipe({ kind: 'beverage', ingredients: latte }));
    expect(r.total.energyKcal).toEqual({ value: 141, partial: false });
    expect(r.total.carbs?.value).toBeCloseTo(0.8 + 7.5 + 11.25, 10);
    expect(r.total.calcium).toEqual({ value: 180, partial: true }); // milk has it; coffee/syrup do not
  });
  it('a drink with only water and ice is a real 0 kcal, not "unavailable"', () => {
    const r = computeRecipe(recipe({ kind: 'beverage', ingredients: [ing(WATER, 200, 'ml'), ing(ICE, 100)] }));
    expect(r.total.energyKcal).toEqual({ value: 0, partial: false });
  });
  it('per 100 mL needs the finished volume and never invents one', () => {
    const r = computeRecipe(recipe({ kind: 'beverage', ingredients: latte }));
    expect(r.per100mlStatus).toBe('needs-final-volume');
    expect(r.per100ml).toBeUndefined();
  });
  it('per 100 mL and per serving from the finished volume', () => {
    const r = computeRecipe(recipe({ kind: 'beverage', ingredients: latte, finalVolumeMl: 250, servings: 1 }));
    expect(r.per100ml?.totals.energyKcal?.value).toBeCloseTo((141 / 250) * 100, 10);
    expect(r.perServing?.energyKcal?.value).toBe(141);
  });
  it('mL of a per-100 g ingredient without density is refused instead of guessed', () => {
    const r = computeRecipe(recipe({ kind: 'beverage', ingredients: [ing(COFFEE, 5, 'ml'), ing(MILK, 100, 'ml')] }));
    expect(r.lines[0]!.ok).toBe(false);
    expect(r.total.energyKcal?.value).toBe(60);
    expect(r.warnings.join(' ')).toContain('1 bahan');
  });
  it('sum-weight estimate is unavailable when a weight is unknown', () => {
    const r = computeRecipe(recipe({ ingredients: [ing(MILK, 100, 'ml'), ing(ICE, 2, 'piece')], allowSumWeightEstimate: true }));
    expect(r.per100gStatus).toBe('needs-final-weight');
  });
});

describe('compareFoods', () => {
  it('lists only nutrients someone has, with deltas against the first food', () => {
    const { basis, rows } = compareFoods([A, B]);
    expect(basis).toBe('per100g');
    const energy = rows.find((x) => x.key === 'energyKcal')!;
    expect(energy.deltas).toEqual([undefined, 250]);
    const fiber = rows.find((x) => x.key === 'fiber')!;
    expect(fiber.values).toEqual([undefined, 3]);
    expect(fiber.deltas).toEqual([undefined, undefined]);
    expect(rows.find((x) => x.key === 'vitC')).toBeUndefined();
  });
  it('flags mixed bases and gives no deltas', () => {
    const { basis, rows } = compareFoods([A, MILK]);
    expect(basis).toBe('mixed');
    expect(rows.every((r) => r.deltas.every((d) => d === undefined))).toBe(true);
  });
});

describe('diary maths', () => {
  const entry = (over: Partial<DiaryEntry>): DiaryEntry => ({
    id: 'e', date: '2026-01-01', time: '08:00', meal: 'sarapan', name: 'x', kind: 'food',
    basis: { values: { energyKcal: 150, fiber: 2 }, unit: 'g', per: 100 }, amount: 200,
    quality: 'user', estimated: false, sourceLabel: 't', createdAt: '', ...over,
  });
  it('scales per-100 g snapshots and per-serving snapshots', () => {
    expect(entryNutrients(entry({})).energyKcal).toBe(300);
    expect(entryNutrients(entry({ basis: { values: { energyKcal: 250 }, unit: 'serving', per: 1 }, amount: 1.5 })).energyKcal).toBe(375);
  });
  it('daily totals mark nutrients missing from an entry as partial', () => {
    const t = totalsFor([entry({}), entry({ id: 'f', basis: { values: { energyKcal: 100 }, unit: 'g', per: 100 }, amount: 100 })]);
    expect(t.energyKcal).toEqual({ value: 400, partial: false });
    expect(t.fiber).toEqual({ value: 4, partial: true });
  });
  it('macro energy share uses 4/4/9 and refuses when a macro is unavailable', () => {
    const s = macroEnergyShare({ protein: { value: 10, partial: false }, carbs: { value: 10, partial: false }, fat: { value: 10, partial: false } });
    expect(s?.kcal).toEqual({ protein: 40, carbs: 40, fat: 90 });
    expect(s!.protein + s!.carbs + s!.fat).toBeCloseTo(1, 10);
    expect(macroEnergyShare({ protein: { value: 10, partial: false } })).toBeUndefined();
  });
});
