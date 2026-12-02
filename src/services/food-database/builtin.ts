import type { FoodRecord } from '../../types/nutrition';
import { INDONESIAN_CORE_FOODS } from './indonesianCore';

const STAMP = '2026-01-01T00:00:00.000Z';

/**
 * Built-in records: (1) plain water and ice, which are definitional (no energy or macros), and (2) a starter set of
 * common foods from `indonesianCore.ts`, which are hand-typed REFERENCE ESTIMATES that are not verified against TKPI or
 * USDA and are labelled "Perkiraan". Verified data only comes from importing the official tables.
 */
export const WATER: FoodRecord = {
  id: 'builtin:air-putih',
  nameId: 'Air putih (tawar)',
  nameEn: 'Plain water',
  altNames: ['air minum', 'air matang', 'air mineral'],
  category: 'beverages',
  state: 'beverage',
  basis: 'per100ml',
  nutrients: { energyKcal: 0, protein: 0, carbs: 0, sugar: 0, fiber: 0, fat: 0, satFat: 0, transFat: 0, cholesterol: 0 },
  source: { kind: 'DEFINISI', datasetId: 'builtin', datasetName: 'Definisi bawaan GiziKalk', reference: 'air-putih' },
  quality: 'verified',
  inert: true,
  densityGPerMl: 1,
  notes: 'Air tawar tanpa tambahan tidak mengandung energi maupun zat gizi makro. Mineral dalam air kran atau air mineral diabaikan. Kerapatan dibulatkan 1 g/mL.',
  lastUpdated: STAMP,
};

export const ICE: FoodRecord = {
  id: 'builtin:es-batu',
  nameId: 'Es batu (dari air tawar)',
  nameEn: 'Plain ice',
  altNames: ['es', 'ice cube'],
  category: 'beverages',
  state: 'beverage',
  basis: 'per100g',
  nutrients: { energyKcal: 0, protein: 0, carbs: 0, sugar: 0, fiber: 0, fat: 0, satFat: 0, transFat: 0, cholesterol: 0 },
  source: { kind: 'DEFINISI', datasetId: 'builtin', datasetName: 'Definisi bawaan GiziKalk', reference: 'es-batu' },
  quality: 'verified',
  inert: true,
  notes: 'Es batu dari air tawar tidak menyumbang energi dan zat gizi makro. Takaran dalam mL tidak dipakai karena rongga antar es membuat volumenya tidak pasti. Isi berat dalam gram bila ingin dicatat.',
  lastUpdated: STAMP,
};

export const BUILTIN_FOODS: readonly FoodRecord[] = [WATER, ICE, ...INDONESIAN_CORE_FOODS];
