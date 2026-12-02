import { describe, expect, it } from 'vitest';
import { checkQty, resolveAmount } from './units';
import { makeFood } from '../../test/fixtures';
import { WATER } from '../food-database/builtin';

describe('checkQty', () => {
  it.each([
    [undefined, 'Isi'],
    [Number.NaN, 'angka'],
    [Number.POSITIVE_INFINITY, 'tidak valid'],
    [-5, 'negatif'],
    [0, 'lebih dari 0'],
    [1e9, 'terlalu besar'],
  ])('rejects %s', (q, msg) => {
    expect(checkQty(q as number | undefined)).toContain(msg);
  });
  it('accepts a normal quantity', () => expect(checkQty(12.5)).toBeUndefined());
});

describe('resolveAmount — mass and volume', () => {
  const dry = makeFood();
  it('grams and kilograms', () => {
    expect(resolveAmount(dry, 200, 'g')).toMatchObject({ ok: true, basisAmount: 200, estimated: false });
    expect(resolveAmount(dry, 1.5, 'kg')).toMatchObject({ ok: true, basisAmount: 1500 });
  });
  it('NEVER assumes 1 mL = 1 g for a per-100 g food', () => {
    const r = resolveAmount(dry, 100, 'ml');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('Kerapatan');
  });
  it('converts mL to g only with a documented density', () => {
    const syrup = makeFood({ densityGPerMl: 1.3 });
    const r = resolveAmount(syrup, 10, 'ml');
    expect(r).toMatchObject({ ok: true, amountMl: 10, estimated: false });
    if (r.ok) expect(r.basisAmount).toBeCloseTo(13, 10);
  });
  it('a density typed by the user is flagged as an estimate', () => {
    const r = resolveAmount(dry, 100, 'ml', { overrideDensity: 0.9 });
    expect(r).toMatchObject({ ok: true, estimated: true });
    if (r.ok) expect(r.basisAmount).toBeCloseTo(90, 10);
  });
  it('rejects a non-positive user density', () => {
    expect(resolveAmount(dry, 100, 'ml', { overrideDensity: 0 }).ok).toBe(false);
  });
  it('per-100 mL food in grams needs density too', () => {
    const milk = makeFood({ basis: 'per100ml' });
    expect(resolveAmount(milk, 100, 'g').ok).toBe(false);
    const r = resolveAmount({ ...milk, densityGPerMl: 1.03 }, 103, 'g');
    if (r.ok) expect(r.basisAmount).toBeCloseTo(100, 10);
    else throw new Error('expected ok');
  });
  it('liters', () => {
    const milk = makeFood({ basis: 'per100ml' });
    expect(resolveAmount(milk, 1, 'l')).toMatchObject({ ok: true, basisAmount: 1000 });
  });
});

describe('resolveAmount — household measures', () => {
  it('uses a documented serving and flags the result as estimated', () => {
    const f = makeFood({ servings: [{ unit: 'piece', label: '1 buah sedang', grams: 50, origin: 'database' }] });
    const r = resolveAmount(f, 2, 'piece');
    expect(r).toMatchObject({ ok: true, basisAmount: 100, estimated: true });
  });
  it('a declared package serving is not an estimate', () => {
    const f = makeFood({ servings: [{ unit: 'serving', label: '1 sachet (25 g)', grams: 25, origin: 'package' }] });
    expect(resolveAmount(f, 2, 'serving')).toMatchObject({ ok: true, basisAmount: 50, estimated: false });
  });
  it('explicit serving selection s0 / s1', () => {
    const f = makeFood({
      servings: [
        { unit: 'cup', label: '1 cangkir', grams: 100, origin: 'database' },
        { unit: 'cup', label: '1 cangkir cincang', grams: 60, origin: 'database' },
      ],
    });
    expect(resolveAmount(f, 1, 's1')).toMatchObject({ ok: true, basisAmount: 60 });
    expect(resolveAmount(f, 1, 's9').ok).toBe(false);
  });
  it('piece with no known weight asks for grams', () => {
    const r = resolveAmount(makeFood(), 1, 'piece');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('gram');
  });
  it('user weight per unit is accepted and flagged', () => {
    expect(resolveAmount(makeFood(), 3, 'slice', { overrideGramsPerUnit: 20 })).toMatchObject({ ok: true, basisAmount: 60, estimated: true });
    expect(resolveAmount(makeFood(), 3, 'slice', { overrideGramsPerUnit: -1 }).ok).toBe(false);
  });
  it('spoon and cup use metric volumes for per-100 mL foods; cup size is configurable', () => {
    const drink = makeFood({ basis: 'per100ml' });
    expect(resolveAmount(drink, 2, 'tbsp')).toMatchObject({ ok: true, basisAmount: 30, estimated: true });
    expect(resolveAmount(drink, 3, 'tsp')).toMatchObject({ ok: true, basisAmount: 15 });
    expect(resolveAmount(drink, 1, 'cup')).toMatchObject({ ok: true, basisAmount: 250 });
    expect(resolveAmount(drink, 1, 'cup', { cupMl: 240 })).toMatchObject({ ok: true, basisAmount: 240 });
  });
  it('spoons for a per-100 g food without density are refused', () => {
    expect(resolveAmount(makeFood(), 1, 'tbsp').ok).toBe(false);
  });
});

describe('resolveAmount — edible portion (BDD)', () => {
  it('converts gross weight with the documented BDD', () => {
    const f = makeFood({ ediblePercent: 70 });
    const r = resolveAmount(f, 100, 'g', { weightBasis: 'gross' });
    if (r.ok) expect(r.basisAmount).toBeCloseTo(70, 10);
    else throw new Error('expected ok');
  });
  it('refuses gross weight when BDD is unknown', () => {
    expect(resolveAmount(makeFood(), 100, 'g', { weightBasis: 'gross' }).ok).toBe(false);
  });
  it('edible weight is used as-is', () => {
    expect(resolveAmount(makeFood({ ediblePercent: 70 }), 100, 'g')).toMatchObject({ ok: true, basisAmount: 100 });
  });
});

describe('plain water', () => {
  it('has a documented density, so mL → g works', () => {
    const r = resolveAmount(WATER, 250, 'ml');
    expect(r).toMatchObject({ ok: true, basisAmount: 250 });
  });
});
