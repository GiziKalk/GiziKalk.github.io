import type { FoodRecord, ProcessingState } from '../../types/nutrition';
import type { IndexedFood } from '../food-database/search';
import { searchFoods } from '../food-database/search';
import type { AiFoodCandidate, AiMatchedItem } from './types';

/**
 * Matches AI-recognized food candidates against GiziKalk's verified/local database.
 * Cooking state is preserved so e.g. "tempe goreng" prioritizes fried records over raw records.
 * AI NEVER provides nutrient values — all nutrition is computed from matched FoodRecords via engine.ts.
 */
export function matchCandidateToDatabase(
  candidate: AiFoodCandidate,
  index: readonly IndexedFood[],
): AiMatchedItem {
  const queries = [candidate.nameId, candidate.nameEn].filter((q): q is string => !!q && q.trim().length > 0);
  const poolMatches = new Map<string, { food: FoodRecord; score: number }>();

  for (const q of queries) {
    // First search with cooking state filter if known
    if (candidate.cookingMethod !== 'unspecified') {
      const exactState = searchFoods(index, q, { state: candidate.cookingMethod }, 6);
      exactState.items.forEach((f, idx) => {
        const prev = poolMatches.get(f.id);
        const s = 100 - idx * 5;
        if (!prev || s > prev.score) poolMatches.set(f.id, { food: f, score: s });
      });
    }
    // Then search broadly as fallback
    const broad = searchFoods(index, q, {}, 8);
    broad.items.forEach((f, idx) => {
      const prev = poolMatches.get(f.id);
      const stateBonus = f.state === candidate.cookingMethod ? 20 : 0;
      const s = 60 - idx * 4 + stateBonus;
      if (!prev || s > prev.score) poolMatches.set(f.id, { food: f, score: s });
    });
  }

  const matches = [...poolMatches.values()]
    .sort((a, b) => b.score - a.score)
    .map((m) => m.food)
    .slice(0, 8);

  const selectedFood = matches[0];
  const isLiquid = candidate.cookingMethod === 'beverage' || selectedFood?.basis === 'per100ml';
  const confirmedG = isLiquid
    ? (candidate.estimatedMl ?? candidate.estimatedG ?? 200)
    : (candidate.estimatedG ?? 100);
  const confirmedUnit: 'g' | 'ml' = isLiquid ? 'ml' : 'g';

  const needsConfirmation: string[] = [];
  if (!selectedFood) {
    needsConfirmation.push('Belum ada kecocokan di basis data lokal — pilih manual atau tambahkan makanan.');
  } else if (selectedFood.state !== candidate.cookingMethod && candidate.cookingMethod !== 'unspecified') {
    needsConfirmation.push(`Metode olah terdeteksi (${stateName(candidate.cookingMethod)}) berbeda dengan catatan basis data (${stateName(selectedFood.state)}).`);
  }
  if (candidate.minG !== undefined && candidate.maxG !== undefined && candidate.maxG - candidate.minG > 25) {
    needsConfirmation.push(`Rentang perkiraan porsi ${candidate.minG}–${candidate.maxG} ${confirmedUnit}. Konfirmasi berat aktual.`);
  }
  if (candidate.hiddenIngredients.length > 0) {
    needsConfirmation.push(`Periksa bahan tambahan tersembunyi: ${candidate.hiddenIngredients.join(', ')}.`);
  }
  if (candidate.estimatedG === undefined && candidate.estimatedMl === undefined) {
    needsConfirmation.push(`Berat belum diperkirakan. Angka ${confirmedG} ${confirmedUnit} hanyalah titik awal, isi berat atau volume sebenarnya.`);
  }
  if (candidate.confidence < 0.7) {
    needsConfirmation.push('Tingkat keyakinan identifikasi sedang/rendah — periksa nama makanan.');
  }

  return {
    candidate,
    matches,
    selectedFood,
    confirmedG,
    confirmedUnit,
    hiddenOilG: 0,
    confirmed: false,
    needsConfirmation,
  };
}

function stateName(s: ProcessingState): string {
  const map: Record<ProcessingState, string> = {
    raw: 'mentah', boiled: 'rebus', fried: 'goreng', grilled: 'bakar/panggang',
    steamed: 'kukus', baked: 'panggang oven', dried: 'kering', prepared: 'olahan',
    packaged: 'kemasan', beverage: 'minuman', unspecified: 'tidak spesifik',
  };
  return map[s] ?? s;
}
