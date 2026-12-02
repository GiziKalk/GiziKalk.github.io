/**
 * Imports TKPI-style tables (CSV or JSON) and generic user tables.
 * The Indonesian Food Composition Table is published as PDF / spreadsheet; this importer accepts the
 * spreadsheet exported as CSV (comma, semicolon or tab; decimal comma or point) or as JSON rows.
 * All values are per 100 g of the edible portion, as TKPI defines them.
 */
import type { FoodRecord, NutrientKey } from '../../types/nutrition';
import { parseCsv } from '../../utils/csv';
import { kjToKcal } from '../nutrition/nutrients';
import { detectState, mapCategory } from './classify';
import { normUnit, parseValue, sanityProblem, toStandardUnit, type ImportMeta, type ImportResult, type MassUnit } from './common';

type MetaField = 'id' | 'name' | 'nameEn' | 'category' | 'source' | 'page' | 'state' | 'bdd';
type Target =
  | { type: 'meta'; field: MetaField }
  | { type: 'energy'; unit: 'kcal' | 'kj'; assumed: boolean }
  | { type: 'nutrient'; key: NutrientKey; hint?: MassUnit };

const ALIASES: Record<string, readonly string[]> = {
  id: ['kode', 'kode bahan', 'kode pangan', 'code', 'id'],
  name: ['nama bahan makanan', 'nama bahan', 'nama makanan', 'nama pangan', 'nama', 'bahan makanan', 'bahan pangan', 'name', 'food name', 'description', 'deskripsi'],
  nameEn: ['nama inggris', 'english name', 'name en', 'nama bahasa inggris', 'nama en'],
  category: ['kelompok', 'kelompok makanan', 'kelompok pangan', 'kategori', 'category', 'group', 'food group'],
  source: ['sumber', 'source', 'sumber data'],
  page: ['halaman', 'hal', 'page'],
  state: ['pengolahan', 'proses', 'state', 'status pengolahan', 'cara pengolahan'],
  bdd: ['bdd', 'bagian dapat dimakan', 'edible portion'],
  energy: ['energi', 'energy', 'kalori', 'kcal', 'energi kal', 'energi kkal', 'energi kj', 'energy kj', 'energy kcal', 'kal', 'calories'],
  water: ['air', 'water', 'kadar air'],
  protein: ['protein'],
  fat: ['lemak', 'fat', 'lemak total', 'total fat', 'total lipid'],
  carbs: ['kh', 'karbohidrat', 'carbohydrate', 'carbohydrates', 'carbs', 'karbohidrat total', 'total carbohydrate'],
  fiber: ['serat', 'fiber', 'fibre', 'serat pangan', 'dietary fiber', 'total dietary fiber'],
  ash: ['abu', 'ash'],
  calcium: ['kalsium', 'calcium', 'ca'],
  phosphorus: ['fosfor', 'phosphorus'],
  iron: ['besi', 'iron', 'fe', 'zat besi'],
  sodium: ['natrium', 'sodium', 'na'],
  potassium: ['kalium', 'potassium'],
  copper: ['tembaga', 'copper', 'cu'],
  zinc: ['seng', 'zinc', 'zn'],
  retinol: ['retinol'],
  betaCarotene: ['b kar', 'bkar', 'beta karoten', 'b karoten', 'betakaroten', 'beta carotene'],
  thiamin: ['thiamin', 'tiamin', 'thiamine', 'vitamin b1', 'vit b1'],
  riboflavin: ['riboflavin', 'vitamin b2', 'vit b2'],
  niacin: ['niasin', 'niacin', 'vitamin b3', 'vit b3'],
  vitC: ['vitamin c', 'vit c', 'asam askorbat'],
  sugar: ['gula', 'sugar', 'sugars', 'gula total', 'total sugar', 'total sugars'],
  satFat: ['lemak jenuh', 'saturated fat', 'sat fat'],
  cholesterol: ['kolesterol', 'cholesterol'],
  vitA: ['vitamin a', 'vit a', 'vitamin a rae'],
  vitD: ['vitamin d', 'vit d'],
  vitE: ['vitamin e', 'vit e'],
  b6: ['vitamin b6', 'vit b6'],
  b12: ['vitamin b12', 'vit b12'],
  folate: ['folat', 'folate', 'asam folat'],
};

const LOOKUP = new Map<string, string>();
for (const [target, names] of Object.entries(ALIASES)) for (const n of names) LOOKUP.set(n, target);

const normHeader = (h: string): string =>
  h.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/[^a-z0-9µ]+/g, ' ').trim();

function unitHint(h: string): string | undefined {
  const m = /[(\[]([^)\]]*)[)\]]/.exec(h);
  if (m?.[1]) return m[1];
  // Header like "Energi kJ" without parentheses
  const w = h.toLowerCase().split(/\s+/).pop();
  return w === 'kj' || w === 'kcal' || w === 'kal' || w === 'kkal' ? w : undefined;
}

function mapHeaders(headers: readonly string[]): Map<number, Target> {
  const out = new Map<number, Target>();
  const used = new Set<string>();
  headers.forEach((h, i) => {
    const target = LOOKUP.get(normHeader(h));
    if (!target) return;
    const hintRaw = unitHint(h);
    const hint = hintRaw ? normUnit(hintRaw) : undefined;
    if (target === 'energy') {
      const unit = hint === 'kj' ? 'kj' : 'kcal';
      const slot = `energy-${unit}`;
      if (used.has(slot)) return;
      used.add(slot);
      out.set(i, { type: 'energy', unit, assumed: hint !== 'kj' && hint !== 'kcal' });
    } else if (['id', 'name', 'nameEn', 'category', 'source', 'page', 'state', 'bdd'].includes(target)) {
      if (used.has(target)) return;
      used.add(target);
      out.set(i, { type: 'meta', field: target as MetaField });
    } else {
      if (used.has(target)) return;
      used.add(target);
      out.set(i, { type: 'nutrient', key: target as NutrientKey, hint: hint === 'g' || hint === 'mg' || hint === 'µg' ? hint : undefined });
    }
  });
  return out;
}

function stateFromRow(cell: string | undefined, name: string): FoodRecord['state'] {
  const fromCell = cell ? detectState(cell) : 'unspecified';
  return fromCell !== 'unspecified' ? fromCell : detectState(name);
}

function readRows(text: string, fileName: string): { rows: unknown[][]; errors: string[] } {
  const trimmed = text.trim();
  const looksJson = /\.json$/i.test(fileName) || trimmed.startsWith('[') || trimmed.startsWith('{');
  if (!looksJson) return { rows: parseCsv(text), errors: [] };
  try {
    const parsed: unknown = JSON.parse(trimmed);
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object'
        ? (Object.values(parsed as Record<string, unknown>).find((v) => Array.isArray(v)) as unknown[] | undefined)
        : undefined;
    if (!list || list.length === 0) return { rows: [], errors: ['JSON tidak berisi daftar baris data.'] };
    const objs = list.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x));
    const headers = [...new Set(objs.flatMap((o) => Object.keys(o)))];
    return { rows: [headers, ...objs.map((o) => headers.map((h) => o[h]))], errors: [] };
  } catch {
    return { rows: [], errors: ['Berkas JSON tidak valid.'] };
  }
}

export interface TableImportOptions {
  /** TKPI = official composition table → "verified". USER = the person's own table → "user". */
  kind: 'TKPI' | 'USER';
}

export function importTable(text: string, fileName: string, meta: ImportMeta, opts: TableImportOptions): ImportResult {
  const notes: string[] = [];
  const read = readRows(text, fileName);
  if (read.errors.length) return { foods: [], skipped: 0, notes, errors: read.errors };

  // Find the header row (exports often have a title above it).
  let headerAt = -1;
  let mapping = new Map<number, Target>();
  for (let r = 0; r < Math.min(read.rows.length, 15); r += 1) {
    const m = mapHeaders((read.rows[r] ?? []).map((c) => String(c ?? '')));
    const hasName = [...m.values()].some((t) => t.type === 'meta' && t.field === 'name');
    const nutrientCols = [...m.values()].filter((t) => t.type !== 'meta').length;
    if (hasName && nutrientCols >= 2) { headerAt = r; mapping = m; break; }
  }
  if (headerAt < 0) {
    return { foods: [], skipped: 0, notes, errors: ['Kolom tidak dikenali. Butuh kolom nama bahan dan minimal dua kolom zat gizi (mis. Energi, Protein, Lemak, KH). Unduh templat untuk melihat format.'] };
  }

  const headerRow = (read.rows[headerAt] ?? []).map((c) => String(c ?? ''));
  const ignored = headerRow.filter((h, i) => h.trim() !== '' && !mapping.has(i));
  if (ignored.length) notes.push(`Kolom tidak dikenali dan diabaikan: ${ignored.join(', ')}.`);
  const assumedEnergy = [...mapping.values()].some((t) => t.type === 'energy' && t.assumed);
  if (assumedEnergy) notes.push('Satuan energi tidak tertera di judul kolom, jadi dianggap kkal.');

  const foods: FoodRecord[] = [];
  const seen = new Set<string>();
  const skipReasons: string[] = [];
  let skipped = 0;

  for (let r = headerAt + 1; r < read.rows.length; r += 1) {
    const row = read.rows[r] ?? [];
    const meta2: Partial<Record<MetaField, string>> = {};
    const values: Partial<Record<NutrientKey, number>> = {};
    let kcal: number | undefined;
    let kj: number | undefined;
    const trace: string[] = [];
    const rowNo = r + 1;

    for (const [col, t] of mapping) {
      const raw = row[col];
      if (t.type === 'meta') {
        const s = raw === null || raw === undefined ? '' : String(raw).trim();
        if (s) meta2[t.field] = s;
        continue;
      }
      const p = parseValue(raw);
      if (p.value === undefined) {
        if (p.note === 'trace' || p.note === 'below') trace.push(t.type === 'energy' ? 'Energi' : t.key);
        continue;
      }
      if (t.type === 'energy') { if (t.unit === 'kj') kj = p.value; else kcal = p.value; continue; }
      const std = toStandardUnit(t.key, p.value, t.hint);
      if (std !== undefined && Number.isFinite(std)) values[t.key] = std;
    }

    const name = meta2.name?.trim();
    if (!name) { skipped += 1; if (skipReasons.length < 8) skipReasons.push(`baris ${rowNo}: nama kosong`); continue; }

    const dataNotes: string[] = [];
    if (kcal !== undefined) values.energyKcal = kcal;
    else if (kj !== undefined) { values.energyKcal = kjToKcal(kj); dataNotes.push('Energi dikonversi dari kJ (1 kkal = 4,184 kJ).'); }
    if (trace.length) dataNotes.push(`Nilai "tr"/"<" (jejak) dianggap tidak tersedia untuk: ${[...new Set(trace)].join(', ')}.`);
    if (meta2.source) dataNotes.push(`Sumber asal baris: ${meta2.source}.`);

    if (Object.keys(values).length === 0) { skipped += 1; if (skipReasons.length < 8) skipReasons.push(`baris ${rowNo} (${name}): tidak ada nilai gizi`); continue; }
    const problem = sanityProblem(values);
    if (problem) { skipped += 1; if (skipReasons.length < 8) skipReasons.push(`baris ${rowNo} (${name}): ${problem}`); continue; }

    let ediblePercent: number | undefined;
    if (meta2.bdd) {
      const b = parseValue(meta2.bdd.replace('%', '')).value;
      if (b !== undefined && b > 0 && b <= 100) ediblePercent = b;
      else dataNotes.push(`BDD "${meta2.bdd}" tidak valid dan diabaikan.`);
    }

    const code = meta2.id?.trim();
    let id = `${meta.datasetId}:${code || `r${rowNo}`}`;
    if (seen.has(id)) id = `${id}-r${rowNo}`;
    seen.add(id);

    foods.push({
      id,
      nameId: name,
      nameEn: meta2.nameEn,
      category: mapCategory(meta2.category, name),
      state: stateFromRow(meta2.state, name),
      basis: 'per100g',
      nutrients: values,
      source: {
        kind: opts.kind,
        datasetId: meta.datasetId,
        datasetName: meta.datasetName,
        reference: code || `baris ${rowNo}`,
        version: meta.version,
        page: meta2.page,
      },
      quality: opts.kind === 'TKPI' ? 'verified' : 'user',
      ediblePercent,
      custom: opts.kind === 'USER' ? true : undefined,
      dataNotes: dataNotes.length ? dataNotes : undefined,
      lastUpdated: meta.now,
    });
  }

  if (skipped) notes.push(`${skipped} baris dilewati: ${skipReasons.join('; ')}${skipped > skipReasons.length ? '; …' : ''}.`);
  const errors = foods.length === 0 ? ['Tidak ada baris yang bisa diimpor.'] : [];
  return { foods, skipped, notes, errors };
}
