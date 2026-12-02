import type { DatasetInfo, DiaryEntry, Favorite, Prefs, Recipe } from '../../types/app';
import type { FoodRecord, NutrientValues } from '../../types/nutrition';
import { isDateKey } from '../../utils/date';
import { ALL_KEYS } from '../nutrition/nutrients';
import { sanitizePrefs } from './prefs';

export const BACKUP_VERSION = 1;

export interface BackupData {
  foods: readonly FoodRecord[]; recipes: readonly Recipe[]; diary: readonly DiaryEntry[]; favorites: readonly Favorite[]; datasets: readonly DatasetInfo[];
}
export interface Backup extends BackupData {
  app: 'GiziKalk';
  version: number;
  exportedAt: string;
  prefs: Prefs;
}

export const buildBackup = (data: BackupData, prefs: Prefs, now: string): Backup => ({
  app: 'GiziKalk', version: BACKUP_VERSION, exportedAt: now, prefs, ...data,
});

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function validValues(v: unknown): v is NutrientValues {
  if (!isObj(v)) return false;
  for (const k of ALL_KEYS) {
    const x = v[k];
    if (x !== undefined && (!isNum(x) || x < 0)) return false;
  }
  return true;
}

function validFood(f: unknown): f is FoodRecord {
  return isObj(f) && isStr(f.id) && isStr(f.nameId) && (f.basis === 'per100g' || f.basis === 'per100ml')
    && validValues(f.nutrients) && isObj(f.source) && isStr(f.source.kind) && isStr(f.quality) && isStr(f.category) && isStr(f.state)
    && (f.servings === undefined || Array.isArray(f.servings));
}
function validRecipe(r: unknown): r is Recipe {
  return isObj(r) && isStr(r.id) && isStr(r.name) && (r.kind === 'food' || r.kind === 'beverage') && Array.isArray(r.ingredients)
    && r.ingredients.every((i) => isObj(i) && isStr(i.id) && validFood(i.food) && isStr(i.unit) && (i.qty === undefined || isNum(i.qty)));
}
function validEntry(e: unknown): e is DiaryEntry {
  return isObj(e) && isStr(e.id) && isDateKey(e.date) && typeof e.time === 'string' && /^\d{2}:\d{2}$/.test(e.time) && isStr(e.meal)
    && isStr(e.name) && isNum(e.amount) && e.amount > 0 && isObj(e.basis) && validValues(e.basis.values)
    && (e.basis.unit === 'g' || e.basis.unit === 'ml' || e.basis.unit === 'serving') && isNum(e.basis.per) && e.basis.per > 0;
}
const validFavorite = (f: unknown): f is Favorite => isObj(f) && isStr(f.id) && isStr(f.refId) && (f.kind === 'food' || f.kind === 'recipe');
const validDataset = (d: unknown): d is DatasetInfo => isObj(d) && isStr(d.id) && isStr(d.name) && isNum(d.count);

export type BackupCheck =
  | { ok: true; backup: Backup; dropped: number; counts: Record<'foods' | 'recipes' | 'diary' | 'favorites' | 'datasets', number> }
  | { ok: false; error: string };

/** Accepts only a GiziKalk backup. Records that fail validation are dropped and counted, never half-imported. */
export function validateBackup(raw: unknown): BackupCheck {
  if (!isObj(raw)) return { ok: false, error: 'Berkas bukan cadangan GiziKalk yang valid.' };
  if (raw.app !== 'GiziKalk') return { ok: false, error: 'Berkas ini bukan cadangan GiziKalk.' };
  if (!isNum(raw.version) || raw.version > BACKUP_VERSION) return { ok: false, error: 'Versi cadangan lebih baru dari aplikasi ini. Perbarui GiziKalk lebih dulu.' };
  let dropped = 0;
  const pick = <T>(key: string, ok: (x: unknown) => x is T): T[] => {
    const arr = raw[key];
    if (arr === undefined) return [];
    if (!Array.isArray(arr)) { dropped += 1; return []; }
    const good = arr.filter(ok);
    dropped += arr.length - good.length;
    return good;
  };
  const backup: Backup = {
    app: 'GiziKalk', version: BACKUP_VERSION,
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : '',
    foods: pick('foods', validFood), recipes: pick('recipes', validRecipe), diary: pick('diary', validEntry),
    favorites: pick('favorites', validFavorite), datasets: pick('datasets', validDataset),
    prefs: sanitizePrefs(raw.prefs),
  };
  const counts = { foods: backup.foods.length, recipes: backup.recipes.length, diary: backup.diary.length, favorites: backup.favorites.length, datasets: backup.datasets.length };
  return { ok: true, backup, dropped, counts };
}
