import type { DiaryEntry, FryingOil, QtyState, Recipe } from '../types/app';
import type { FoodRecord, IngredientInput } from '../types/nutrition';
import { defaultUnit } from '../services/nutrition/units';
import { uid } from '../utils/id';
import { createStore } from './store';

export type DiaryItem = { kind: 'food'; food: FoodRecord; qty?: QtyState } | { kind: 'recipe'; recipe: Recipe };
export type DiaryRequest =
  | { mode: 'new'; item?: DiaryItem; date?: string; meal?: string }
  | { mode: 'edit'; entry: DiaryEntry };

/** The "add to food diary" dialog is mounted once in the shell; any page opens it through this store. */
export const diaryDialog = createStore<DiaryRequest | null>(null);
export const openDiary = (req: DiaryRequest = { mode: 'new' }) => diaryDialog.set(req);

export const MAX_COMPARE = 4;
export const compareStore = createStore<string[]>([]);
export function toggleCompare(id: string): boolean {
  const cur = compareStore.get();
  if (cur.includes(id)) { compareStore.set(cur.filter((x) => x !== id)); return true; }
  if (cur.length >= MAX_COMPARE) return false;
  compareStore.set([...cur, id]);
  return true;
}

export const compareDialog = createStore<boolean>(false);
export const importDialog = createStore<boolean>(false);
export const productDialog = createStore<boolean>(false);
export const productTab = createStore<'barcode' | 'cari' | 'pindai'>('barcode');
export const openProduct = (tab: 'barcode' | 'cari' | 'pindai' = 'barcode') => { productTab.set(tab); productDialog.set(true); };
export const foodDetail = createStore<FoodRecord | undefined>(undefined);
export const customFoodDialog = createStore<{ open: boolean; food?: FoodRecord }>({ open: false });

// ---------- drafts that survive page changes and reloads ----------
export interface CalcDraft extends QtyState { food?: FoodRecord }
export const calcDraft = createStore<CalcDraft>({ qty: 100, unit: 'g' }, 'calc');

export interface RecipeDraft {
  id?: string;
  name: string;
  kind: 'food' | 'beverage';
  category: string;
  ingredients: IngredientInput[];
  servings: number | undefined;
  finalWeightG?: number;
  finalVolumeMl?: number;
  allowSumWeightEstimate?: boolean;
  fryingOil?: FryingOil;
  notes?: string;
  createdAt?: string;
}
export const emptyRecipe = (kind: 'food' | 'beverage' = 'food'): RecipeDraft => ({
  name: '', kind, category: kind === 'food' ? 'lauk' : 'kopi', ingredients: [], servings: 1,
});
export const recipeDraft = createStore<RecipeDraft>(emptyRecipe(), 'recipe');

export function chooseForCalculator(food: FoodRecord): void {
  calcDraft.set({ food, qty: 100, unit: defaultUnit(food) });
}

export function addFoodToRecipeDraft(food: FoodRecord, kind?: 'food' | 'beverage'): void {
  recipeDraft.set((r) => ({
    ...(kind && r.ingredients.length === 0 ? { ...r, kind, category: kind === 'food' ? 'lauk' : 'kopi' } : r),
    ingredients: [...r.ingredients, { id: uid(), food, qty: 100, unit: defaultUnit(food) }],
  }));
}
