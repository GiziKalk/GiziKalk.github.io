import type { DiaryEntry, Recipe } from '../types/app';
import type { NutrientKey } from '../types/nutrition';
import { toCsv, type Cell } from '../utils/csv';
import { entryNutrients } from './nutrition/diary';
import type { RecipeResult, Totals } from './nutrition/engine';
import { NUTRIENT_BY_KEY } from './nutrition/nutrients';
import { UNIT_LABEL, isServingSel } from './nutrition/units';

const COLS: readonly NutrientKey[] = ['energyKcal', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium'];
const colHead = (k: NutrientKey) => `${NUTRIENT_BY_KEY[k].label} (${NUTRIENT_BY_KEY[k].unit})`;
const QUALITY: Record<string, string> = { verified: 'Basis data terverifikasi', packaged: 'Deklarasi kemasan', user: 'Data pengguna', estimated: 'Perkiraan' };

/** Exports exact (unrounded) values. A blank cell means the nutrient is unavailable, not zero. */
export function diaryToCsv(entries: readonly DiaryEntry[]): string {
  const sorted = [...entries].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const rows: Cell[][] = [['Tanggal', 'Jam', 'Waktu makan', 'Nama', 'Jumlah', 'Satuan', ...COLS.map(colHead), 'Sumber', 'Kualitas data', 'Perkiraan ukuran', 'Catatan']];
  for (const e of sorted) {
    const n = entryNutrients(e);
    rows.push([e.date, e.time, e.meal, e.name, e.amount, e.basis.unit === 'serving' ? 'porsi' : e.basis.unit === 'ml' ? 'mL' : 'g',
      ...COLS.map((k) => n[k]), e.sourceLabel, QUALITY[e.quality] ?? e.quality, e.estimated ? 'ya' : 'tidak', e.note ?? '']);
  }
  return toCsv(rows);
}

export function recipeToCsv(recipe: Pick<Recipe, 'name' | 'servings'>, r: RecipeResult): string {
  const rows: Cell[][] = [['Resep', recipe.name], []];
  rows.push(['Bahan', 'Jumlah (g)', 'Jumlah (mL)', ...COLS.map(colHead), 'Sumber', 'Referensi', 'Kualitas data', 'Perkiraan', 'Catatan']);
  const all = r.oil ? [...r.lines, r.oil] : r.lines;
  for (const l of all) {
    rows.push([l.id === '__oil__' ? `${l.food.nameId} (minyak terserap)` : l.food.nameId, l.amountG, l.amountMl,
      ...COLS.map((k) => l.nutrients[k]), l.food.source.datasetName ?? l.food.source.kind, l.food.source.reference ?? '',
      QUALITY[l.food.quality] ?? l.food.quality, l.estimated ? 'ya' : 'tidak', l.ok ? l.notes.join(' ') : (l.error ?? '')]);
  }
  const block = (label: string, t: Totals | undefined, extra: Cell[] = []) => {
    if (!t) return;
    rows.push([label, ...extra, ...(extra.length ? [] : ['', '']), ...COLS.map((k) => t[k]?.value), t.energyKcal?.partial ? 'sebagian data tidak lengkap' : '']);
  };
  rows.push([]);
  block('Total resep', r.total);
  block(`Per porsi (${recipe.servings ?? '?'} porsi)`, r.perServing);
  block(r.per100g?.mode === 'sum-estimate' ? 'Per 100 g (PERKIRAAN dari jumlah bahan)' : 'Per 100 g (berat akhir terukur)', r.per100g?.totals);
  block('Per 100 mL', r.per100ml?.totals);
  return toCsv(rows);
}

export const unitName = (u: string): string => (isServingSel(u as never) ? 'porsi' : (UNIT_LABEL as Record<string, string>)[u] ?? u);
