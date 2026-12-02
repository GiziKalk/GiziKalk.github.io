import type { CategoryId, FoodRecord, NutrientKey, NutrientValues, ProcessingState } from '../../types/nutrition';

export interface AiFoodCandidate {
  id: string;
  nameId: string;
  nameEn?: string;
  category: CategoryId | string;
  cookingMethod: ProcessingState;
  estimatedG?: number;
  minG?: number;
  maxG?: number;
  estimatedMl?: number;
  portionLabel?: string;
  confidence: number;
  visibleIngredients: string[];
  hiddenIngredients: string[];
  uncertaintyNote?: string;
}

export interface AiFoodAnalysisResult {
  sceneSummary: string;
  engine: 'cloud-vision' | 'on-device-cv';
  model?: string;
  rawLabels?: { className: string; probability: number }[];
  items: AiFoodCandidate[];
}

export interface AiMatchedItem {
  candidate: AiFoodCandidate;
  matches: FoodRecord[];
  selectedFood?: FoodRecord;
  confirmedG: number;
  confirmedUnit: 'g' | 'ml';
  hiddenOilG: number;
  confirmed: boolean;
  needsConfirmation: string[];
}

export interface OcrPackageExtraction {
  productName?: string;
  brand?: string;
  variant?: string;
  netQuantity?: string;
  servingSize?: string;
  servingsPerPackage?: number;
  ingredientsText?: string;
  allergens?: string[];
  expiryDate?: string;
  nutritionText: string;
}

export interface ParsedNutritionLabel {
  basis: 'per100g' | 'per100ml' | 'perServing' | 'perPackage';
  servingSizeAmount?: number;
  servingSizeUnit?: 'g' | 'ml';
  servingsPerPackage?: number;
  nutrientsRaw: NutrientValues;
  nutrientsPer100: NutrientValues;
  akgPercent: Partial<Record<NutrientKey, number>>;
  warnings: string[];
  recognizedLines: number;
}

export interface OcrBarcodeDiff {
  key: NutrientKey;
  label: string;
  unit: string;
  barcodeValue?: number;
  ocrValue?: number;
  percentDiff?: number;
}
