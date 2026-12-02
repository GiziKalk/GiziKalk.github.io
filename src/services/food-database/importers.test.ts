import { describe, expect, it } from 'vitest';
import { importTable } from './tables';
import { importUsdaJson } from './usda';
import { parseValue } from './common';
import { parseCsv, toCsv } from '../../utils/csv';
import { detectState, mapCategory } from './classify';
import { buildIndex, searchFoods } from './search';
import { computeIngredient } from '../nutrition/engine';

const meta = { datasetId: 'test-ds', datasetName: 'Dataset Uji', version: 'uji-1', now: '2026-01-01T00:00:00.000Z' };

// SYNTHETIC rows in the TKPI spreadsheet layout (semicolons, decimal commas, "-" and "tr"). Not real food data.
const TKPI_CSV = [
  'Tabel Komposisi Pangan Indonesia - contoh format uji;;;;;;;;',
  'KODE;NAMA BAHAN MAKANAN;SUMBER;AIR (g);ENERGI (Kal);PROTEIN (g);LEMAK (g);KH (g);SERAT (g);KALSIUM (mg);BESI (mg);RETINOL (mcg);BDD (%);KELOMPOK',
  'UJ001;Contoh uji goreng;TKPI 2017;50,5;250;10,25;12;28,5;-;120;2,5;tr;70;Serealia',
  'UJ002;Contoh uji segar;TKPI 2017;80;100;5;1;15;2,2;10;0,4;12;100;Sayuran',
  'UJ003;;TKPI 2017;1;1;1;1;1;1;1;1;1;1;x',
  'UJ004;Baris mustahil;TKPI 2017;10;50;150;1;1;1;1;1;1;1;x',
  'UJ005;Baris kosong gizi;;;;;;;;;;;;',
].join('\n');

describe('parseValue', () => {
  it.each([
    ['12,5', 12.5], ['12.5', 12.5], ['0', 0], ['1.234,5', 1234.5], ['1,234.5', 1234.5], [7, 7],
  ])('parses %s', (raw, expected) => expect(parseValue(raw).value).toBe(expected));
  it('missing markers are missing, not zero', () => {
    for (const raw of ['', '-', 'nd', 'N/A', null, undefined]) expect(parseValue(raw).value).toBeUndefined();
  });
  it('trace and below-detection are flagged, not zero', () => {
    expect(parseValue('tr')).toEqual({ note: 'trace' });
    expect(parseValue('<0,1')).toEqual({ note: 'below' });
  });
  it('rejects garbage and negatives', () => {
    expect(parseValue('abc').note).toBe('invalid');
    expect(parseValue('-3').note).toBe('negative');
    expect(parseValue(Number.NaN).note).toBe('invalid');
  });
});

describe('csv', () => {
  it('parses quotes, escaped quotes and CRLF', () => {
    expect(parseCsv('a,b\r\n"x, y","he said ""hi"""\r\n')).toEqual([['a', 'b'], ['x, y', 'he said "hi"']]);
  });
  it('detects semicolons', () => expect(parseCsv('a;b\n1;2')).toEqual([['a', 'b'], ['1', '2']]));
  it('neutralises formula injection when exporting', () => {
    expect(toCsv([['=SUM(A1)', 5, '-x']])).toContain("'=SUM(A1),5,'-x");
  });
});

describe('importTable (TKPI layout)', () => {
  const r = importTable(TKPI_CSV, 'tkpi.csv', meta, { kind: 'TKPI' });
  it('imports valid rows and skips impossible or empty ones', () => {
    expect(r.errors).toEqual([]);
    expect(r.foods.map((f) => f.nameId)).toEqual(['Contoh uji goreng', 'Contoh uji segar']);
    expect(r.skipped).toBe(3);
    expect(r.notes.join(' ')).toContain('melebihi batas fisik');
  });
  it('keeps decimal commas, units and per-100 g basis', () => {
    const f = r.foods[0]!;
    expect(f.basis).toBe('per100g');
    expect(f.nutrients).toMatchObject({ energyKcal: 250, protein: 10.25, fat: 12, carbs: 28.5, calcium: 120, iron: 2.5, water: 50.5 });
  });
  it('"-" and "tr" are unavailable, never zero', () => {
    const f = r.foods[0]!;
    expect('fiber' in f.nutrients).toBe(false);
    expect('retinol' in f.nutrients).toBe(false);
    expect(f.dataNotes?.join(' ')).toContain('retinol');
    expect(r.foods[1]!.nutrients.retinol).toBe(12);
  });
  it('preserves reference, version, dataset, BDD, row source and state', () => {
    const f = r.foods[0]!;
    expect(f.source).toMatchObject({ kind: 'TKPI', reference: 'UJ001', version: 'uji-1', datasetId: 'test-ds' });
    expect(f.ediblePercent).toBe(70);
    expect(f.dataNotes?.join(' ')).toContain('TKPI 2017');
    expect(f.state).toBe('fried');
    expect(f.quality).toBe('verified');
    expect(f.category).toBe('grains');
  });
  it('imported records feed the engine unchanged', () => {
    const f = r.foods[0]!;
    const res = computeIngredient({ id: 'x', food: f, qty: 200, unit: 'g' });
    expect(res.nutrients.energyKcal).toBe(500);
    const gross = computeIngredient({ id: 'x', food: f, qty: 100, unit: 'g', weightBasis: 'gross' });
    expect(gross.nutrients.energyKcal).toBeCloseTo(175, 10);
  });
  it('user tables are labelled as user data', () => {
    const u = importTable(TKPI_CSV, 'mine.csv', meta, { kind: 'USER' });
    expect(u.foods[0]!.quality).toBe('user');
    expect(u.foods[0]!.source.kind).toBe('USER');
    expect(u.foods[0]!.custom).toBe(true);
  });
  it('converts kJ and header units, and reports unknown columns', () => {
    const csv = 'Nama,Energi (kJ),Natrium (g),Serat kasar\nContoh kJ,418.4,0.5,3';
    const k = importTable(csv, 'k.csv', meta, { kind: 'USER' });
    expect(k.foods[0]!.nutrients.energyKcal).toBeCloseTo(100, 10);
    expect(k.foods[0]!.nutrients.sodium).toBeCloseTo(500, 10);
    expect(k.foods[0]!.dataNotes?.join(' ')).toContain('kJ');
    expect(k.notes.join(' ')).toContain('Serat kasar');
  });
  it('prefers kcal when both energy columns exist', () => {
    const csv = 'Nama,Energi (kcal),Energi (kJ),Protein\nContoh,100,999,1';
    expect(importTable(csv, 'e.csv', meta, { kind: 'USER' }).foods[0]!.nutrients.energyKcal).toBe(100);
  });
  it('accepts JSON rows and skips title lines before the header', () => {
    const json = JSON.stringify([{ Kode: 'J1', 'Nama Bahan': 'Contoh JSON', Energi: 80, Protein: 4 }]);
    expect(importTable(json, 'a.json', meta, { kind: 'TKPI' }).foods[0]!.nutrients).toMatchObject({ energyKcal: 80, protein: 4 });
  });
  it('reports unrecognised files instead of importing nonsense', () => {
    expect(importTable('foo,bar\n1,2', 'x.csv', meta, { kind: 'TKPI' }).errors[0]).toContain('Kolom tidak dikenali');
    expect(importTable('{oops', 'x.json', meta, { kind: 'TKPI' }).errors[0]).toContain('JSON');
  });
});

// SYNTHETIC USDA-shaped JSON (documented FDC structure). Values are test inputs only.
const usdaFood = (over: object = {}) => ({
  fdcId: 900001, description: 'Test food, cooked, fried', dataType: 'SR Legacy', publicationDate: '4/1/2019',
  foodCategory: { description: 'Poultry Products' },
  foodNutrients: [
    { nutrient: { number: '208', unitName: 'kcal' }, amount: 200 },
    { nutrient: { number: '203', unitName: 'g' }, amount: 20 },
    { nutrient: { number: '204', unitName: 'g' }, amount: 10 },
    { nutrient: { number: '205', unitName: 'g' }, amount: 0 },
    { nutrient: { number: '307', unitName: 'mg' }, amount: 80 },
    { nutrient: { number: '328', unitName: 'µg' }, amount: 1.5 },
    { nutrient: { number: '291', unitName: 'g' } },
  ],
  foodPortions: [
    { gramWeight: 240, amount: 1, modifier: 'cup', measureUnit: { name: 'undetermined' } },
    { gramWeight: 100, amount: 2, modifier: 'slice', measureUnit: { name: 'undetermined' } },
    { gramWeight: 50, amount: 1, portionDescription: '1 medium', measureUnit: { name: 'undetermined' } },
  ],
  ...over,
});

describe('importUsdaJson', () => {
  const doc = { SRLegacyFoods: [usdaFood(), usdaFood({ fdcId: 900002, description: 'Brand thing', brandOwner: 'X' }), usdaFood({ fdcId: 900003, description: 'Bad', foodNutrients: [{ nutrient: { number: '203', unitName: 'g' }, amount: 400 }] })] };
  const r = importUsdaJson(JSON.stringify(doc), meta);
  it('imports by nutrient number, skips branded and impossible values', () => {
    expect(r.foods).toHaveLength(1);
    expect(r.skipped).toBe(2);
    expect(r.notes.join(' ')).toContain('Branded');
  });
  it('maps values; missing amounts stay missing; zero stays zero', () => {
    const f = r.foods[0]!;
    expect(f.nutrients).toMatchObject({ energyKcal: 200, protein: 20, fat: 10, carbs: 0, sodium: 80, vitD: 1.5 });
    expect('fiber' in f.nutrients).toBe(false);
  });
  it('keeps provenance and detects state and category', () => {
    const f = r.foods[0]!;
    expect(f.source).toMatchObject({ kind: 'USDA', reference: '900001', page: 'SR Legacy' });
    expect(f.source.url).toContain('900001');
    expect(f.state).toBe('fried');
    expect(f.category).toBe('meat');
    expect(f.quality).toBe('verified');
  });
  it('maps portions to grams per ONE unit, flagged as database table', () => {
    const s = r.foods[0]!.servings!;
    expect(s.find((x) => x.unit === 'cup')).toMatchObject({ grams: 240, origin: 'database' });
    expect(s.find((x) => x.unit === 'slice')).toMatchObject({ grams: 50, label: '1 undetermined slice'.replace('undetermined ', '') });
    expect(s.find((x) => x.label === '1 medium')).toMatchObject({ unit: 'piece', grams: 50 });
  });
  it('accepts the API search shape and converts kJ', () => {
    const api = { foods: [{ fdcId: 5, description: 'Api food', dataType: 'Foundation', foodNutrients: [
      { nutrientNumber: '268', unitName: 'KJ', value: 418.4 }, { nutrientNumber: '203', unitName: 'G', value: 3 },
      { nutrientNumber: '301', unitName: 'G', value: 0.1 }] }] };
    const a = importUsdaJson(JSON.stringify(api), meta);
    expect(a.foods[0]!.nutrients.energyKcal).toBeCloseTo(100, 10);
    expect(a.foods[0]!.nutrients.calcium).toBeCloseTo(100, 10); // grams converted to mg
    expect(a.foods[0]!.dataNotes?.join(' ')).toContain('kJ');
  });
  it('reports bad files', () => {
    expect(importUsdaJson('not json', meta).errors[0]).toContain('JSON');
    expect(importUsdaJson('{"x":1}', meta).errors[0]).toContain('USDA');
  });
});

describe('classification and search', () => {
  it('detects processing state from Indonesian and English names', () => {
    expect(detectState('Tempe goreng')).toBe('fried');
    expect(detectState('Ayam, rebus')).toBe('boiled');
    expect(detectState('Rice, white, raw')).toBe('raw');
    expect(detectState('Chicken, broilers or fryers, breast')).toBe('unspecified');
    expect(detectState('Ikan bakar')).toBe('grilled');
  });
  it('maps categories', () => {
    expect(mapCategory('Dairy and Egg Products', 'Egg, whole, raw')).toBe('eggs');
    expect(mapCategory('Dairy and Egg Products', 'Milk, whole')).toBe('dairy');
    expect(mapCategory('Sayuran', 'Bayam')).toBe('vegetables');
    expect(mapCategory(undefined, 'Telur ayam')).toBe('eggs');
  });
  const foods = importTable(
    'Nama,Energi,Protein\nAyam goreng,250,20\nAyam rebus,170,25\nNasi putih,130,2.5\nTelur ayam rebus,150,12\nChicken breast,165,31',
    'x.csv', meta, { kind: 'USER' },
  ).foods;
  const idx = buildIndex(foods);
  it('finds Indonesian and English names through synonyms', () => {
    expect(searchFoods(idx, 'ayam').items.map((f) => f.nameId)).toEqual(expect.arrayContaining(['Ayam goreng', 'Ayam rebus', 'Chicken breast']));
    expect(searchFoods(idx, 'chicken').items.map((f) => f.nameId)).toContain('Ayam goreng');
  });
  it('requires every word and ranks name matches first', () => {
    const r = searchFoods(idx, 'ayam rebus').items.map((f) => f.nameId);
    expect(r[0]).toBe('Ayam rebus');
    expect(r).not.toContain('Nasi putih');
  });
  it('filters by chip and state, and ignores accents/case', () => {
    expect(searchFoods(idx, '', { category: 'fried' }).items.map((f) => f.nameId)).toEqual(['Ayam goreng']);
    expect(searchFoods(idx, 'NASI').items).toHaveLength(1);
    expect(searchFoods(idx, 'xyz').total).toBe(0);
  });
});
