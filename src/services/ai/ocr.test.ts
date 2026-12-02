import { describe, expect, it } from 'vitest';
import { compareOcrWithFood, parseNutritionLabelText } from './ocr';
import { makeFood as f } from '../../test/fixtures';

describe('parseNutritionLabelText', () => {
  it('parses Indonesian per-serving label with comma decimals and normalizes to per 100 mL', () => {
    const raw = `
      Takaran saji: 200 mL
      2 sajian per kemasan
      Energi total: 140 kkal
      Protein: 6,5 g (11%)
      Lemak total: 5,0 g
      Karbohidrat total: 18 g
      Gula: 12 g
      Natrium: 95 mg
    `;
    const res = parseNutritionLabelText(raw);
    expect(res.basis).toBe('perServing');
    expect(res.servingSizeAmount).toBe(200);
    expect(res.servingSizeUnit).toBe('ml');
    expect(res.servingsPerPackage).toBe(2);
    expect(res.nutrientsRaw.energyKcal).toBe(140);
    expect(res.nutrientsRaw.protein).toBe(6.5);
    expect(res.nutrientsPer100.energyKcal).toBeCloseTo(70, 5);
    expect(res.nutrientsPer100.protein).toBeCloseTo(3.25, 5);
    expect(res.nutrientsPer100.sodium).toBeCloseTo(47.5, 5);
    expect(res.akgPercent.protein).toBe(11);
  });

  it('converts kJ energy and salt (g) to kcal and sodium (mg) on per 100 g labels', () => {
    const raw = `
      Per 100 g
      Energy: 418.4 kJ
      Protein: 4 g
      Salt: 1.25 g
    `;
    const res = parseNutritionLabelText(raw);
    expect(res.basis).toBe('per100g');
    expect(res.nutrientsPer100.energyKcal).toBeCloseTo(100, 1);
    expect(res.nutrientsPer100.sodium).toBeCloseTo(500, 1);
  });

  it('compares OCR values with barcode FoodRecord and flags differences', () => {
    const food = f({ nutrients: { energyKcal: 100, protein: 5, carbs: 10 } });
    const ocr = parseNutritionLabelText('Per 100 g\nEnergi total: 150 kkal\nProtein: 5 g');
    const diffs = compareOcrWithFood(ocr, food);
    const energyDiff = diffs.find((d) => d.key === 'energyKcal');
    expect(energyDiff?.barcodeValue).toBe(100);
    expect(energyDiff?.ocrValue).toBe(150);
    expect(energyDiff?.percentDiff).toBeCloseTo(33.33, 1);
  });
});
