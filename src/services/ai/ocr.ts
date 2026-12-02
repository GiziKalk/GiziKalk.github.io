import type { FoodRecord, NutrientKey, NutrientValues } from '../../types/nutrition';
import { kjToKcal, NUTRIENT_BY_KEY } from '../nutrition/nutrients';
import type { OcrBarcodeDiff, ParsedNutritionLabel } from './types';

function parseNum(raw: string): number | undefined {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return undefined;
  // Handle Indonesian comma decimal (e.g. "12,5") vs thousand separator ("1.250" or "1,250")
  let normalized = cleaned;
  if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    normalized = cleaned.replace(/\./g, '');
  } else if (/^\d+,\d+$/.test(cleaned)) {
    normalized = cleaned.replace(',', '.');
  } else if (/^\d{1,3}(,\d{3})+\.\d+$/.test(cleaned)) {
    normalized = cleaned.replace(/,/g, '');
  } else if (/^\d{1,3}(\.\d{3})+,\d+$/.test(cleaned)) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else {
    normalized = cleaned.replace(',', '.');
  }
  const n = Number(normalized);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

const LINE_PATTERNS: readonly { key: NutrientKey; re: RegExp; defaultUnit: 'kcal' | 'g' | 'mg' | 'mcg' }[] = [
  { key: 'energyKcal', re: /(?:energi total|energi|kalori|calories|energy)\b/i, defaultUnit: 'kcal' },
  { key: 'protein', re: /\b(?:protein)\b/i, defaultUnit: 'g' },
  { key: 'satFat', re: /(?:lemak jenuh|saturated fat)/i, defaultUnit: 'g' },
  { key: 'transFat', re: /(?:lemak trans|trans fat)/i, defaultUnit: 'g' },
  { key: 'fat', re: /(?:lemak total|total fat|\blemak\b|\bfat\b)/i, defaultUnit: 'g' },
  { key: 'cholesterol', re: /(?:kolesterol|cholesterol)/i, defaultUnit: 'mg' },
  { key: 'addedSugar', re: /(?:gula tambahan|added sugar)/i, defaultUnit: 'g' },
  { key: 'sugar', re: /(?:\bgula\b|\bsugars?\b)/i, defaultUnit: 'g' },
  { key: 'fiber', re: /(?:serat pangan|serat|dietary fiber|\bfiber\b)/i, defaultUnit: 'g' },
  { key: 'carbs', re: /(?:karbohidrat total|total carbohydrate|karbohidrat|carbohydrate)/i, defaultUnit: 'g' },
  { key: 'sodium', re: /(?:natrium|sodium|\bgaram\b|\bsalt\b)/i, defaultUnit: 'mg' },
  { key: 'calcium', re: /(?:kalsium|calcium)/i, defaultUnit: 'mg' },
  { key: 'iron', re: /(?:zat besi|\bbesi\b|\biron\b)/i, defaultUnit: 'mg' },
  { key: 'potassium', re: /(?:kalium|potassium)/i, defaultUnit: 'mg' },
  { key: 'vitA', re: /(?:vitamin\s*a\b|vit\.?\s*a\b)/i, defaultUnit: 'mcg' },
  { key: 'vitC', re: /(?:vitamin\s*c\b|vit\.?\s*c\b)/i, defaultUnit: 'mg' },
  { key: 'vitD', re: /(?:vitamin\s*d\b|vit\.?\s*d\b)/i, defaultUnit: 'mcg' },
];

function toStandardUnit(key: NutrientKey, value: number, rawUnit: string | undefined, line: string): number {
  const u = (rawUnit ?? '').toLowerCase();
  if (key === 'energyKcal') {
    if (u === 'kj') return kjToKcal(value);
    return value;
  }
  const target = NUTRIENT_BY_KEY[key].unit;
  if (target === 'g') {
    if (u === 'mg') return value / 1000;
    if (u === 'mcg' || u === 'µg' || u === 'ug') return value / 1e6;
    return value;
  }
  if (target === 'mg') {
    if (u === 'g') {
      // Salt declared in grams: sodium = salt / 2.5 * 1000 mg
      if (/\b(?:garam|salt)\b/i.test(line) && !/\b(?:natrium|sodium)\b/i.test(line)) {
        return (value / 2.5) * 1000;
      }
      return value * 1000;
    }
    if (u === 'mcg' || u === 'µg' || u === 'ug') return value / 1000;
    return value;
  }
  if (target === 'µg') {
    if (u === 'mg') return value * 1000;
    if (u === 'g') return value * 1e6;
    return value;
  }
  return value;
}

/**
 * Parses raw OCR text of a Nutrition Facts label into structured nutrient values.
 * Never fabricates missing nutrients; preserves unit conversion & basis metadata.
 */
export function parseNutritionLabelText(text: string): ParsedNutritionLabel {
  const warnings: string[] = [];
  const nutrientsRaw: NutrientValues = {};
  const akgPercent: Partial<Record<NutrientKey, number>> = {};

  let basis: ParsedNutritionLabel['basis'] = 'perServing';
  let servingSizeAmount: number | undefined;
  let servingSizeUnit: 'g' | 'ml' | undefined;
  let servingsPerPackage: number | undefined;

  if (/per\s*100\s*ml/i.test(text)) {
    basis = 'per100ml';
  } else if (/per\s*100\s*g/i.test(text)) {
    basis = 'per100g';
  } else if (/per\s*(?:kemasan|package|pack|bungkus|botol)/i.test(text) && !/takaran saji|serving size/i.test(text)) {
    basis = 'perPackage';
  }

  const servingMatch = text.match(/(?:takaran saji|serving size|per sajian|1 sajian)[^\d\n]{0,20}(\d+(?:[.,]\d+)?)\s*(ml|mL|g|gr|gram)\b/i);
  if (servingMatch) {
    servingSizeAmount = parseNum(servingMatch[1]);
    servingSizeUnit = /ml/i.test(servingMatch[2]) ? 'ml' : 'g';
  }

  const packMatch = text.match(/(\d+(?:[.,]\d+)?)\s*(?:sajian per kemasan|servings? per (?:container|package))/i);
  if (packMatch) {
    servingsPerPackage = parseNum(packMatch[1]);
  }

  let recognizedLines = 0;
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  for (const line of lines) {
    for (const pat of LINE_PATTERNS) {
      if (!pat.re.test(line)) continue;
      if (nutrientsRaw[pat.key] !== undefined) break;
      const valMatch = line.match(/(\d+(?:[.,]\d+)?)\s*(kkal|kcal|kj|mcg|µg|ug|mg|g)\b/i)
        ?? line.match(/[:\s]\s*(\d+(?:[.,]\d+)?)\s*$/);
      if (!valMatch) break;
      const numVal = parseNum(valMatch[1]);
      if (numVal === undefined) break;
      const stdVal = toStandardUnit(pat.key, numVal, valMatch[2], line);
      nutrientsRaw[pat.key] = stdVal;
      recognizedLines += 1;

      const akgMatch = line.match(/(\d+(?:[.,]\d+)?)\s*%/);
      if (akgMatch) {
        const pct = parseNum(akgMatch[1]);
        if (pct !== undefined) akgPercent[pat.key] = pct;
      }
      break;
    }
  }

  const nutrientsPer100: NutrientValues = {};
  if (basis === 'per100g' || basis === 'per100ml') {
    Object.assign(nutrientsPer100, nutrientsRaw);
  } else if (servingSizeAmount && servingSizeAmount > 0) {
    const factor = 100 / servingSizeAmount;
    for (const [k, v] of Object.entries(nutrientsRaw) as [NutrientKey, number][]) {
      nutrientsPer100[k] = v * factor;
    }
  } else {
    warnings.push('Ukuran takaran saji (g atau mL) tidak terdeteksi, sehingga nilai belum bisa dinormalisasi ke per 100 g/mL.');
  }

  if (recognizedLines === 0) {
    warnings.push('Tidak ada baris nutrisi yang berhasil dikenali dari teks OCR.');
  }

  return {
    basis,
    servingSizeAmount,
    servingSizeUnit,
    servingsPerPackage,
    nutrientsRaw,
    nutrientsPer100,
    akgPercent,
    warnings,
    recognizedLines,
  };
}

/** Compares OCR-extracted per-100 values against a barcode FoodRecord to highlight discrepancies. */
export function compareOcrWithFood(ocr: ParsedNutritionLabel, food: FoodRecord): OcrBarcodeDiff[] {
  const keys: NutrientKey[] = ['energyKcal', 'protein', 'carbs', 'sugar', 'fiber', 'fat', 'satFat', 'sodium'];
  const diffs: OcrBarcodeDiff[] = [];
  for (const key of keys) {
    const bv = food.nutrients[key];
    const ov = ocr.nutrientsPer100[key];
    if (bv === undefined && ov === undefined) continue;
    const def = NUTRIENT_BY_KEY[key];
    let percentDiff: number | undefined;
    if (bv !== undefined && ov !== undefined) {
      const denom = Math.max(bv, ov, 0.01);
      percentDiff = Math.abs(bv - ov) / denom * 100;
    }
    diffs.push({
      key,
      label: def.label,
      unit: def.unit === 'kcal' ? 'kkal' : def.unit,
      barcodeValue: bv,
      ocrValue: ov,
      percentDiff,
    });
  }
  return diffs;
}
