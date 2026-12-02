import type { DatasetInfo, DiaryEntry, Favorite, Prefs, Recipe } from '../../types/app';
import type { FoodRecord } from '../../types/nutrition';
import { BUILTIN_FOODS } from '../food-database/builtin';
import { Collection } from './collection';
import { prefsStore } from './prefs';
import { buildBackup, type Backup } from './backup';
import { clearDrafts } from './prefs';

export const foodsCol = new Collection<FoodRecord>('foods');
export const recipesCol = new Collection<Recipe>('recipes');
export const diaryCol = new Collection<DiaryEntry>('diary');
export const favoritesCol = new Collection<Favorite>('favorites');
export const datasetsCol = new Collection<DatasetInfo>('datasets');
const ALL = [foodsCol, recipesCol, diaryCol, favoritesCol, datasetsCol] as const;

export async function initStorage(): Promise<{ persistent: boolean }> {
  await Promise.all(ALL.map((c) => c.load()));
  return { persistent: ALL.every((c) => c.persistent) };
}

export const builtinIds: ReadonlySet<string> = new Set(BUILTIN_FOODS.map((f) => f.id));
export const findFood = (id: string): FoodRecord | undefined => BUILTIN_FOODS.find((f) => f.id === id) ?? foodsCol.get(id);

export const CUSTOM_DATASET = 'custom';
export const OFF_DATASET = 'off-saved';

async function recount(datasetId: string, base: Omit<DatasetInfo, 'count' | 'importedAt' | 'skipped' | 'notes'>): Promise<void> {
  const count = foodsCol.getSnapshot().filter((f) => f.source.datasetId === datasetId).length;
  if (count === 0) { await datasetsCol.remove(datasetId); return; }
  const prev = datasetsCol.get(datasetId);
  await datasetsCol.put({ ...base, count, importedAt: new Date().toISOString(), skipped: prev?.skipped ?? 0, notes: prev?.notes ?? [] });
}

/** Replaces a previously imported copy of the same dataset, then registers it. */
export async function importDataset(foods: FoodRecord[], info: DatasetInfo): Promise<void> {
  const old = foodsCol.getSnapshot().filter((f) => f.source.datasetId === info.id).map((f) => f.id);
  const keep = new Set(foods.map((f) => f.id));
  await foodsCol.removeMany(old.filter((id) => !keep.has(id)));
  await foodsCol.putMany(foods);
  await datasetsCol.put(info);
}

export async function removeDataset(id: string): Promise<void> {
  const ids = foodsCol.getSnapshot().filter((f) => f.source.datasetId === id).map((f) => f.id);
  const gone = new Set(ids);
  await foodsCol.removeMany(ids);
  await favoritesCol.removeMany(favoritesCol.getSnapshot().filter((f) => f.kind === 'food' && gone.has(f.refId)).map((f) => f.id));
  await datasetsCol.remove(id);
}

export async function saveCustomFood(food: FoodRecord): Promise<void> {
  await foodsCol.put({
    ...food,
    custom: true,
    quality: 'user',
    source: { kind: 'USER', datasetId: CUSTOM_DATASET, datasetName: 'Data buatan saya', reference: food.id },
  });
  await recount(CUSTOM_DATASET, { id: CUSTOM_DATASET, kind: 'USER', name: 'Makanan buatan saya' });
}

export async function saveProduct(food: FoodRecord): Promise<void> {
  await foodsCol.put(food);
  await recount(OFF_DATASET, { id: OFF_DATASET, kind: 'OFF', name: 'Produk Open Food Facts tersimpan' });
}

export async function deleteFood(id: string): Promise<void> {
  const food = foodsCol.get(id);
  await foodsCol.remove(id);
  await favoritesCol.removeMany(favoritesCol.getSnapshot().filter((f) => f.kind === 'food' && f.refId === id).map((f) => f.id));
  const ds = food?.source.datasetId;
  if (ds === CUSTOM_DATASET) await recount(CUSTOM_DATASET, { id: CUSTOM_DATASET, kind: 'USER', name: 'Makanan buatan saya' });
  if (ds === OFF_DATASET) await recount(OFF_DATASET, { id: OFF_DATASET, kind: 'OFF', name: 'Produk Open Food Facts tersimpan' });
}

export async function toggleFavorite(kind: 'food' | 'recipe', refId: string): Promise<boolean> {
  const id = `${kind}:${refId}`;
  if (favoritesCol.has(id)) { await favoritesCol.remove(id); return false; }
  await favoritesCol.put({ id, kind, refId, createdAt: new Date().toISOString() });
  return true;
}

export const exportBackup = (): Backup =>
  buildBackup({
    foods: foodsCol.getSnapshot(), recipes: recipesCol.getSnapshot(), diary: diaryCol.getSnapshot(),
    favorites: favoritesCol.getSnapshot(), datasets: datasetsCol.getSnapshot(),
  }, prefsStore.getSnapshot(), new Date().toISOString());

export async function restoreBackup(b: Backup, mode: 'merge' | 'replace'): Promise<void> {
  if (mode === 'replace') await Promise.all(ALL.map((c) => c.clear()));
  await foodsCol.putMany(b.foods);
  await recipesCol.putMany(b.recipes);
  await diaryCol.putMany(b.diary);
  await favoritesCol.putMany(b.favorites);
  await datasetsCol.putMany(b.datasets);
  const cur = prefsStore.getSnapshot();
  prefsStore.set(mode === 'replace' ? b.prefs : { ...cur, ...b.prefs, targets: { ...cur.targets, ...b.prefs.targets }, recentSearches: cur.recentSearches });
}

export async function clearAllPersonalData(): Promise<void> {
  await Promise.all(ALL.map((c) => c.clear()));
  prefsStore.reset();
  clearDrafts();
}

export type { Prefs };

export const storagePersistent = (): boolean => ALL.every((c) => c.persistent);
