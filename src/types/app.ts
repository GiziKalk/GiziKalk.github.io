import type { DataQuality, FoodRecord, IngredientInput, NutrientKey, NutrientValues, UnitSel } from './nutrition';

export interface FryingOil {
  food: FoodRecord;
  /** Oil poured into the pan (informational only — never counted). */
  pouredG?: number;
  /** Oil actually absorbed by the food. Only this is counted. */
  absorbedG?: number;
  /** true = measured by the user, false = the user's estimate. */
  measured: boolean;
}

export interface Recipe {
  id: string;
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
  createdAt: string;
  updatedAt: string;
}

export type RecipeInput = Pick<
  Recipe,
  'kind' | 'ingredients' | 'servings' | 'finalWeightG' | 'finalVolumeMl' | 'allowSumWeightEstimate' | 'fryingOil'
>;

export interface DiaryEntry {
  id: string;
  /** Local calendar day, YYYY-MM-DD. */
  date: string;
  /** HH:mm */
  time: string;
  meal: string;
  name: string;
  kind: 'food' | 'recipe' | 'product' | 'custom';
  /** Snapshot: values per `per` units of `unit`. Consumed nutrition = values × amount / per. */
  basis: { values: NutrientValues; unit: 'g' | 'ml' | 'serving'; per: number };
  amount: number;
  /** How the person measured it, e.g. "2 cangkir" (the amount above is always in g, mL or servings). */
  measure?: string;
  partialKeys?: NutrientKey[];
  quality: DataQuality;
  estimated: boolean;
  sourceLabel: string;
  foodId?: string;
  recipeId?: string;
  note?: string;
  createdAt: string;
}

export interface Favorite {
  id: string;
  kind: 'food' | 'recipe';
  refId: string;
  note?: string;
  createdAt: string;
}

export interface DatasetInfo {
  id: string;
  kind: 'TKPI' | 'USDA' | 'OFF' | 'USER';
  name: string;
  version?: string;
  importedAt: string;
  count: number;
  skipped: number;
  fileName?: string;
  notes: string[];
}

export type TargetKey = 'energyKcal' | 'protein' | 'carbs' | 'fat' | 'fiber' | 'sugar' | 'sodium';

export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
export type NutritionGoal = 'maintain' | 'balanced' | 'muscle' | 'deficit_mild' | 'gain';

export interface PersonalProfile {
  displayName?: string;
  age?: number;
  heightCm?: number;
  weightKg?: number;
  activityLevel?: ActivityLevel;
  goal?: NutritionGoal;
  dietaryPrefs?: string[];
}

export interface WeightEntry {
  date: string;
  weightKg: number;
}

export interface AiConfig {
  /** Backend proxy URL (Cloudflare Worker / backend server). Never an API key! */
  proxyUrl?: string;
  /** User explicitly consented to sending food photos to the configured AI proxy. */
  consentGiven?: boolean;
}

export interface Prefs {
  targets: Partial<Record<TargetKey, number>>;
  /** Volume of one "cup" in mL. Indonesian recipes commonly use 250 mL. */
  cupMl: number;
  recentSearches: string[];
  customMeals: { id: string; label: string }[];
  profile?: PersonalProfile;
  weightHistory?: WeightEntry[];
  waterTargetMl?: number;
  /** Daily water intake in mL keyed by YYYY-MM-DD. */
  waterLog?: Record<string, number>;
  aiConfig?: AiConfig;
}

/** What a person typed for one food: amount, unit and the optional corrections that go with it. */
export interface QtyState {
  qty: number | undefined;
  unit: UnitSel;
  weightBasis?: 'edible' | 'gross';
  overrideDensity?: number;
  overrideGramsPerUnit?: number;
}
