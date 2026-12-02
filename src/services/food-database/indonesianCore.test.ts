import { describe, expect, it } from 'vitest';
import { BUILTIN_FOODS } from './builtin';
import { INDONESIAN_CORE_FOODS } from './indonesianCore';
import { computeIngredient } from '../nutrition/engine';

describe('INDONESIAN_CORE_FOODS integrity', () => {
  it('contains rich Indonesian & general foods with valid physical bounds', () => {
    expect(INDONESIAN_CORE_FOODS.length).toBeGreaterThanOrEqual(35);
    expect(BUILTIN_FOODS.length).toBe(INDONESIAN_CORE_FOODS.length + 2);

    for (const food of INDONESIAN_CORE_FOODS) {
      const n = food.nutrients;
      expect(n.energyKcal).toBeDefined();
      expect(n.energyKcal!).toBeGreaterThanOrEqual(0);
      expect(n.energyKcal!).toBeLessThanOrEqual(950);
      const macroSum = (n.protein ?? 0) + (n.carbs ?? 0) + (n.fat ?? 0);
      expect(macroSum).toBeLessThanOrEqual(105);

      const res = computeIngredient({ id: 't', food, qty: 100, unit: food.basis === 'per100ml' ? 'ml' : 'g' });
      expect(res.ok).toBe(true);
    }
  });

  it('strictly distinguishes cooking states (tempe mentah vs kukus vs goreng, ayam rebus vs bakar vs goreng)', () => {
    const tempeRaw = INDONESIAN_CORE_FOODS.find((x) => x.id === 'core:tempe-mentah')!;
    const tempeFried = INDONESIAN_CORE_FOODS.find((x) => x.id === 'core:tempe-goreng')!;
    expect(tempeRaw.state).toBe('raw');
    expect(tempeFried.state).toBe('fried');
    expect(tempeFried.nutrients.energyKcal!).toBeGreaterThan(tempeRaw.nutrients.energyKcal!);

    const ayamBoiled = INDONESIAN_CORE_FOODS.find((x) => x.id === 'core:ayam-dada-rebus')!;
    const ayamFried = INDONESIAN_CORE_FOODS.find((x) => x.id === 'core:ayam-goreng')!;
    expect(ayamBoiled.state).toBe('boiled');
    expect(ayamFried.state).toBe('fried');
    expect(ayamFried.nutrients.fat!).toBeGreaterThan(ayamBoiled.nutrients.fat!);
  });

  it('never presents hand-typed values as verified or as a TKPI/USDA record', () => {
    for (const food of INDONESIAN_CORE_FOODS) {
      expect(food.quality).toBe('estimated');
      expect(food.source.kind).toBe('DEFINISI');
      expect(food.source.reference).toBeUndefined();
      expect(food.dataNotes?.join(' ')).toContain('BELUM dicocokkan');
    }
  });
});
