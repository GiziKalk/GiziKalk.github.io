import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { Collection } from './collection';
import { resetConnection } from './idb';
import { buildBackup, validateBackup } from './backup';
import { DEFAULT_PREFS, sanitizePrefs } from './prefs';
import { diaryToCsv, recipeToCsv } from '../export';
import { computeRecipe } from '../nutrition/engine';
import { ing, makeFood } from '../../test/fixtures';
import type { DiaryEntry, Recipe } from '../../types/app';

beforeEach(() => {
  resetConnection();
  (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory();
});

const entry = (over: Partial<DiaryEntry> = {}): DiaryEntry => ({
  id: 'e1', date: '2026-03-01', time: '12:30', meal: 'makan-siang', name: 'Bahan Uji A', kind: 'food',
  basis: { values: { energyKcal: 150, protein: 10 }, unit: 'g', per: 100 }, amount: 200,
  quality: 'user', estimated: false, sourceLabel: 'Uji', createdAt: '2026-03-01T05:30:00.000Z', ...over,
});

describe('Collection (IndexedDB)', () => {
  it('persists across a fresh load', async () => {
    const a = new Collection<DiaryEntry>('diary');
    await a.load();
    await a.putMany([entry(), entry({ id: 'e2', name: 'Lain' })]);
    expect(a.getSnapshot()).toHaveLength(2);

    resetConnection();
    const b = new Collection<DiaryEntry>('diary');
    await b.load();
    expect(b.getSnapshot().map((e) => e.id).sort()).toEqual(['e1', 'e2']);
    expect(b.get('e1')?.amount).toBe(200);
  });
  it('updates, removes and clears', async () => {
    const c = new Collection<DiaryEntry>('diary');
    await c.load();
    await c.put(entry());
    await c.put(entry({ amount: 50 }));
    expect(c.getSnapshot()).toHaveLength(1);
    expect(c.get('e1')?.amount).toBe(50);
    await c.put(entry({ id: 'e2' }));
    await c.remove('e1');
    expect(c.getSnapshot().map((e) => e.id)).toEqual(['e2']);
    await c.clear();
    resetConnection();
    const d = new Collection<DiaryEntry>('diary');
    await d.load();
    expect(d.getSnapshot()).toHaveLength(0);
  });
  it('notifies subscribers with a new snapshot reference', async () => {
    const c = new Collection<DiaryEntry>('diary');
    await c.load();
    let calls = 0;
    const off = c.subscribe(() => { calls += 1; });
    const before = c.getSnapshot();
    await c.put(entry());
    expect(calls).toBe(1);
    expect(c.getSnapshot()).not.toBe(before);
    off();
    await c.put(entry({ id: 'x' }));
    expect(calls).toBe(1);
  });
  it('falls back to memory when IndexedDB is unavailable and says so', async () => {
    (globalThis as { indexedDB: unknown }).indexedDB = undefined;
    resetConnection();
    const c = new Collection<DiaryEntry>('diary');
    await c.load();
    expect(c.persistent).toBe(false);
    await c.put(entry());
    expect(c.getSnapshot()).toHaveLength(1);
  });
});

describe('backup', () => {
  const food = makeFood();
  const recipe: Recipe = {
    id: 'r1', name: 'Resep Uji', kind: 'food', category: 'lauk', ingredients: [ing(food, 100)], servings: 2,
    createdAt: '2026-03-01T00:00:00.000Z', updatedAt: '2026-03-01T00:00:00.000Z',
  };
  const data = { foods: [food], recipes: [recipe], diary: [entry()], favorites: [], datasets: [] };

  it('round-trips through JSON', () => {
    const json = JSON.parse(JSON.stringify(buildBackup(data, DEFAULT_PREFS, '2026-03-02T00:00:00.000Z')));
    const r = validateBackup(json);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.dropped).toBe(0);
      expect(r.counts).toMatchObject({ foods: 1, recipes: 1, diary: 1 });
      expect(r.backup.recipes[0]!.ingredients[0]!.food.nameId).toBe('Bahan Uji A');
    }
  });
  it('rejects other files and newer versions', () => {
    expect(validateBackup('x').ok).toBe(false);
    expect(validateBackup({ app: 'Lain' }).ok).toBe(false);
    expect(validateBackup({ app: 'GiziKalk', version: 99 }).ok).toBe(false);
  });
  it('drops corrupted records and counts them', () => {
    const bad = JSON.parse(JSON.stringify(buildBackup(data, DEFAULT_PREFS, 'x')));
    bad.diary.push({ id: 'z', date: '2026-13-45', time: '99', meal: 'm', name: 'n', amount: 1 });
    bad.diary.push({ ...entry({ id: 'neg' }), amount: -5 });
    bad.foods.push({ ...food, id: 'neg', nutrients: { energyKcal: -1 } });
    const r = validateBackup(bad);
    expect(r.ok && r.dropped).toBe(3);
    expect(r.ok && r.counts.diary).toBe(1);
    expect(r.ok && r.counts.foods).toBe(1);
  });
});

describe('prefs sanitising', () => {
  it('keeps only valid values', () => {
    const p = sanitizePrefs({ targets: { protein: 120, fat: -3, bogus: 5, energyKcal: Number.NaN }, cupMl: 5, recentSearches: ['a', 3, ''], customMeals: [{ id: 'x', label: ' Sahur ' }, { id: 1 }] });
    expect(p.targets).toEqual({ protein: 120 });
    expect(p.cupMl).toBe(250);
    expect(p.recentSearches).toEqual(['a']);
    expect(p.customMeals).toEqual([{ id: 'x', label: 'Sahur' }]);
  });
});

describe('CSV export', () => {
  it('exports unrounded values and leaves unavailable nutrients blank', () => {
    const csv = diaryToCsv([entry()]);
    const [head, row] = csv.replace('\uFEFF', '').trim().split('\r\n');
    expect(head).toContain('Energi (kcal)');
    expect(row).toContain(',300,20,,'); // 150×2, 10×2, carbs unavailable → empty
  });
  it('guards against formula injection in names', () => {
    expect(diaryToCsv([entry({ name: '=HYPERLINK("x")' })])).toContain(`"'=HYPERLINK(""x"")"`);
  });
  it('exports a recipe with ingredient breakdown and totals', () => {
    const r = computeRecipe({ kind: 'food', ingredients: [ing(makeFood(), 200)], servings: 2, finalWeightG: 180 });
    const csv = recipeToCsv({ name: 'Resep Uji', servings: 2 }, r);
    expect(csv).toContain('Resep Uji');
    expect(csv).toContain('Total resep');
    expect(csv).toContain('Per porsi (2 porsi)');
    expect(csv).toContain('Per 100 g (berat akhir terukur)');
  });
});
