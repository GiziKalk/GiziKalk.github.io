export type NutrientKey =
  | 'energyKcal' | 'protein' | 'carbs' | 'sugar' | 'addedSugar' | 'fiber'
  | 'fat' | 'satFat' | 'transFat' | 'cholesterol' | 'water' | 'ash'
  | 'sodium' | 'calcium' | 'iron' | 'potassium' | 'magnesium' | 'zinc' | 'phosphorus' | 'copper'
  | 'vitA' | 'retinol' | 'betaCarotene' | 'vitC' | 'vitD' | 'vitE'
  | 'thiamin' | 'riboflavin' | 'niacin' | 'b6' | 'b12' | 'folate';

/** A nutrient that is absent from the object is UNAVAILABLE — it is never treated as zero. */
export type NutrientValues = Partial<Record<NutrientKey, number>>;

export type DataQuality = 'verified' | 'packaged' | 'user' | 'estimated';
export type SourceKind = 'TKPI' | 'USDA' | 'OFF' | 'USER' | 'DEFINISI';

export interface FoodSource {
  kind: SourceKind;
  datasetId?: string;
  datasetName?: string;
  /** Record identifier inside the source (TKPI code, USDA fdcId, barcode). */
  reference?: string;
  version?: string;
  /** Page / table reference when the source provides one. */
  page?: string;
  url?: string;
}

export type ProcessingState =
  | 'raw' | 'boiled' | 'fried' | 'grilled' | 'steamed' | 'baked' | 'dried' | 'prepared' | 'packaged' | 'beverage' | 'unspecified';

export type CategoryId =
  | 'grains' | 'vegetables' | 'fruits' | 'meat' | 'seafood' | 'eggs' | 'dairy' | 'legumes'
  | 'indonesian' | 'fried' | 'snacks' | 'beverages' | 'packaged' | 'cooking' | 'other';

export type ServingUnit = 'piece' | 'slice' | 'tbsp' | 'tsp' | 'cup' | 'serving';
export type ServingOrigin = 'database' | 'package' | 'user';

export interface Serving {
  unit: ServingUnit;
  label: string;
  grams?: number;
  ml?: number;
  origin: ServingOrigin;
}

export interface FoodRecord {
  id: string;
  nameId: string;
  nameEn?: string;
  altNames?: string[];
  category: CategoryId;
  state: ProcessingState;
  /** All nutrient values are expressed per 100 g or per 100 ml, never mixed. */
  basis: 'per100g' | 'per100ml';
  nutrients: NutrientValues;
  source: FoodSource;
  quality: DataQuality;
  /** TKPI "BDD": percentage of the item that is edible. Values are per 100 g of the EDIBLE part. */
  ediblePercent?: number;
  servings?: Serving[];
  /** Only set when the source documents it. Never guessed. */
  densityGPerMl?: number;
  /** Plain water / ice: contributes nothing and never counts as "missing data". */
  inert?: boolean;
  brand?: string;
  barcode?: string;
  imageUrl?: string;
  ingredientsText?: string;
  allergens?: string[];
  packageQuantity?: string;
  servingsPerPackage?: number;
  nutriScore?: string;
  novaGroup?: number;
  custom?: boolean;
  notes?: string;
  /** Data-quality remarks produced by the importer (kJ conversion, trace values, ...). */
  dataNotes?: string[];
  lastUpdated: string;
  sourceUpdated?: string;
}

export type UnitSel = 'g' | 'kg' | 'ml' | 'l' | ServingUnit | `s${number}`;

export interface IngredientInput {
  id: string;
  /** Snapshot of the food record, so a recipe stays traceable even if the dataset is removed. */
  food: FoodRecord;
  qty: number | undefined;
  unit: UnitSel;
  weightBasis?: 'edible' | 'gross';
  overrideDensity?: number;
  overrideGramsPerUnit?: number;
}
