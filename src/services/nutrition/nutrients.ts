import type { NutrientKey } from '../../types/nutrition';

export type NutrientUnit = 'kcal' | 'g' | 'mg' | 'µg';
export type NutrientGroup = 'umum' | 'lemak' | 'mineral' | 'vitamin' | 'lain';

export interface NutrientDef {
  key: NutrientKey;
  label: string;
  unit: NutrientUnit;
  group: NutrientGroup;
  decimals: number;
}

export const NUTRIENTS: readonly NutrientDef[] = [
  { key: 'energyKcal', label: 'Energi', unit: 'kcal', group: 'umum', decimals: 0 },
  { key: 'protein', label: 'Protein', unit: 'g', group: 'umum', decimals: 1 },
  { key: 'carbs', label: 'Karbohidrat', unit: 'g', group: 'umum', decimals: 1 },
  { key: 'sugar', label: 'Gula total', unit: 'g', group: 'umum', decimals: 1 },
  { key: 'addedSugar', label: 'Gula tambahan', unit: 'g', group: 'umum', decimals: 1 },
  { key: 'fiber', label: 'Serat pangan', unit: 'g', group: 'umum', decimals: 1 },
  { key: 'fat', label: 'Lemak total', unit: 'g', group: 'lemak', decimals: 1 },
  { key: 'satFat', label: 'Lemak jenuh', unit: 'g', group: 'lemak', decimals: 1 },
  { key: 'transFat', label: 'Lemak trans', unit: 'g', group: 'lemak', decimals: 2 },
  { key: 'cholesterol', label: 'Kolesterol', unit: 'mg', group: 'lemak', decimals: 0 },
  { key: 'sodium', label: 'Natrium', unit: 'mg', group: 'mineral', decimals: 0 },
  { key: 'calcium', label: 'Kalsium', unit: 'mg', group: 'mineral', decimals: 0 },
  { key: 'iron', label: 'Zat besi', unit: 'mg', group: 'mineral', decimals: 2 },
  { key: 'potassium', label: 'Kalium', unit: 'mg', group: 'mineral', decimals: 0 },
  { key: 'magnesium', label: 'Magnesium', unit: 'mg', group: 'mineral', decimals: 0 },
  { key: 'zinc', label: 'Seng', unit: 'mg', group: 'mineral', decimals: 2 },
  { key: 'phosphorus', label: 'Fosfor', unit: 'mg', group: 'mineral', decimals: 0 },
  { key: 'copper', label: 'Tembaga', unit: 'mg', group: 'mineral', decimals: 2 },
  { key: 'vitA', label: 'Vitamin A (RAE)', unit: 'µg', group: 'vitamin', decimals: 0 },
  { key: 'retinol', label: 'Retinol', unit: 'µg', group: 'vitamin', decimals: 0 },
  { key: 'betaCarotene', label: 'β-karoten', unit: 'µg', group: 'vitamin', decimals: 0 },
  { key: 'vitC', label: 'Vitamin C', unit: 'mg', group: 'vitamin', decimals: 1 },
  { key: 'vitD', label: 'Vitamin D', unit: 'µg', group: 'vitamin', decimals: 1 },
  { key: 'vitE', label: 'Vitamin E', unit: 'mg', group: 'vitamin', decimals: 2 },
  { key: 'thiamin', label: 'Tiamin (B1)', unit: 'mg', group: 'vitamin', decimals: 2 },
  { key: 'riboflavin', label: 'Riboflavin (B2)', unit: 'mg', group: 'vitamin', decimals: 2 },
  { key: 'niacin', label: 'Niasin (B3)', unit: 'mg', group: 'vitamin', decimals: 2 },
  { key: 'b6', label: 'Vitamin B6', unit: 'mg', group: 'vitamin', decimals: 2 },
  { key: 'b12', label: 'Vitamin B12', unit: 'µg', group: 'vitamin', decimals: 2 },
  { key: 'folate', label: 'Folat', unit: 'µg', group: 'vitamin', decimals: 0 },
  { key: 'water', label: 'Air', unit: 'g', group: 'lain', decimals: 1 },
  { key: 'ash', label: 'Abu', unit: 'g', group: 'lain', decimals: 2 },
];

export const ALL_KEYS: readonly NutrientKey[] = NUTRIENTS.map((n) => n.key);
export const NUTRIENT_BY_KEY = Object.fromEntries(NUTRIENTS.map((n) => [n.key, n])) as Record<NutrientKey, NutrientDef>;

export const GROUP_LABEL: Record<NutrientGroup, string> = {
  umum: 'Energi dan zat gizi makro',
  lemak: 'Lemak dan kolesterol',
  mineral: 'Mineral',
  vitamin: 'Vitamin',
  lain: 'Komposisi lain',
};

/** 1 kcal = 4.184 kJ (thermochemical calorie). */
export const KJ_PER_KCAL = 4.184;
export const kcalToKj = (kcal: number) => kcal * KJ_PER_KCAL;
export const kjToKcal = (kj: number) => kj / KJ_PER_KCAL;

export const isNutrientKey = (k: string): k is NutrientKey => k in NUTRIENT_BY_KEY;
